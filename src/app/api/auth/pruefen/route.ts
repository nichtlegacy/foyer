import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { KEIN_CACHE } from "@/server/auth-hilfe";
import { fixtureMode } from "@/server/config";
import { sichererPfad } from "@/lib/onboarding";
import { brauchtOnboarding, zielNachLogin } from "@/server/nutzer";
import { anmelden, pinAbfragen } from "@/server/plex";
import { clientIp, RateLimit } from "@/server/ratelimit";
import { holen, verbrauchen } from "@/server/ruecksprung";
import { cookieOptionen, getSession, sessionCookieOptionen, sessionSecret } from "@/server/session";
import { PIN_COOKIE, SESSION_COOKIE, erzeugeSession, verifyPin } from "@/server/sitzung";

const limit = new RateLimit(40, 1);

/** Ziel für eine schon bestehende Sitzung (das andere Fenster hat die PIN verbraucht): dieselbe Onboarding-Weiche wie beim Login */
function zielFuer(plexId: number, next: string | null): string {
  try {
    return brauchtOnboarding(plexId) ? "/willkommen" : (next ?? "/");
  } catch {
    return next ?? "/";
  }
}

const antwort = (body: object, status = 200) => NextResponse.json(body, { status, headers: KEIN_CACHE });

function abschliessen(
  store: Awaited<ReturnType<typeof cookies>>,
  r: Awaited<ReturnType<typeof anmelden>>,
  secret: string,
  next: string | null,
  hier: boolean,
) {
  store.set(PIN_COOKIE, "", cookieOptionen(0, "/api/auth"));
  if (r === "kein-zugang") {
    store.set(SESSION_COOKIE, "", { ...sessionCookieOptionen(), maxAge: 0 });
    return antwort({ status: "kein-zugang" }, 403);
  }
  store.set(SESSION_COOKIE, erzeugeSession({ p: r.plexId, n: r.name, l: r.libs }, secret), sessionCookieOptionen());
  let ziel = next ?? "/";
  try {
    ziel = zielNachLogin(r, next);
  } catch {
    console.error("[login] Onboarding progress is not readable");
  }
  return antwort({ status: "ok", ziel, ...(hier ? { hier } : {}) });
}

/**
 * Abfrage der PIN und Abschluss der Anmeldung. Ohne das zugehörige PIN-Cookie zeigt die Abfrage nur
 * den Namen des geprüften Kontos. Erst der Formular-POST löst den Schlüssel ein. Die Origin-Prüfung
 * in src/proxy.ts gilt für beide POSTs.
 */
export async function POST(request: Request) {
  const secret = sessionSecret();
  if (fixtureMode() || !secret) return antwort({ status: "fehler" }, 503);
  if (!limit.erlaubt(clientIp(request.headers))) return antwort({ status: "zu-oft" }, 429);
  const store = await cookies();
  const url = new URL(request.url);
  const next = sichererPfad(url.searchParams.get("next"));
  const formular = request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded");
  const form = formular ? await request.formData().catch(() => null) : null;
  const formSchluessel = form?.get("w");
  const w = formular ? (typeof formSchluessel === "string" ? formSchluessel : null) : url.searchParams.get("w");
  const eigene = verifyPin(store.get(PIN_COOKIE)?.value, secret);
  const eintrag = holen(w);
  const passend = eigene && (!w || eigene.w === w || (!eigene.w && eintrag?.id === eigene.id && eintrag.code === eigene.code));
  if (formular || !passend) {
    // Das andere Fenster war schneller: die Sitzung steht schon.
    const s = await getSession();
    if (s) {
      return antwort({ status: "ok", ziel: zielFuer(s.plexId, next) });
    }
  }
  if (formular) {
    if (form?.get("bestaetigen") !== "1" || !w || !eintrag?.anmeldung || !verbrauchen(w, eintrag)) {
      return antwort({ status: "abgelaufen" });
    }
    return abschliessen(store, eintrag.anmeldung, secret, next, true);
  }
  const pin = passend ? eigene : eintrag;
  if (!pin) return antwort({ status: "abgelaufen" });
  try {
    if (eintrag?.anmeldung) {
      if (holen(w) !== eintrag) return antwort({ status: "abgelaufen" });
      if (!passend) return antwort({ status: "bestaetigen", name: eintrag.anmeldung.name });
      if (!verbrauchen(w, eintrag)) return antwort({ status: "abgelaufen" });
      return abschliessen(store, eintrag.anmeldung, secret, next, false);
    }
    const token = await pinAbfragen(pin.id, pin.code);
    if (token === null) return antwort({ status: "wartet" });
    if (token === "abgelaufen") {
      if (eintrag) verbrauchen(w, eintrag);
      if (passend) store.set(PIN_COOKIE, "", cookieOptionen(0, "/api/auth"));
      return antwort({ status: "abgelaufen" });
    }
    if (passend) {
      if (eintrag && !verbrauchen(w, eintrag)) return antwort({ status: "wartet" });
      return abschliessen(store, await anmelden(token), secret, next, false);
    }
    const r = await anmelden(token);
    if (!eintrag || holen(w) !== eintrag) return antwort({ status: "abgelaufen" });
    if (r === "kein-zugang") {
      verbrauchen(w, eintrag);
      return antwort({ status: "kein-zugang" }, 403);
    }
    // Beim Bestätigen gilt genau das Konto, dessen Namen die Seite angezeigt hat.
    eintrag.anmeldung ??= r;
    return antwort({ status: "bestaetigen", name: eintrag.anmeldung.name });
  } catch {
    // Bei Fehlern vor der Bestätigung bleibt die PIN samt Rücksprung für einen neuen Versuch offen.
    return antwort({ status: "nicht-erreichbar" }, 502);
  }
}
