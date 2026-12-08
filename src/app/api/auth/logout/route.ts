import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicBase } from "@/server/auth-hilfe";
import { ueberallAbmelden } from "@/server/nutzer";
import { cookieOptionen, sessionCookieOptionen, sessionSecret } from "@/server/session";
import { PIN_COOKIE, SESSION_COOKIE, verifySession } from "@/server/sitzung";

let schreibfehlerGemeldet = false;

/**
 * Abmelden per POST (Formulare im Kontomenü). Die Origin-Prüfung für POST macht src/proxy.ts.
 * Mit `ueberall=1` gelten auch alle anderen Sitzungen dieser Person nicht mehr (andere Geräte, ein gestohlenes Cookie).
 * Die Plex-ID kommt aus dem signierten Cookie, nie aus dem Formular.
 */
export async function POST(request: Request) {
  const store = await cookies();
  const form = await request.formData().catch(() => null);
  const secret = sessionSecret();
  const d = secret ? verifySession(store.get(SESSION_COOKIE)?.value, secret) : null;
  let fehlgeschlagen = false;
  if (d && form?.get("ueberall") === "1") {
    try {
      ueberallAbmelden(d.p, d.n);
    } catch {
      if (!schreibfehlerGemeldet) console.error("[logout] Signing out on all devices could not be saved");
      schreibfehlerGemeldet = true;
      fehlgeschlagen = true;
    }
  }
  const res = fehlgeschlagen
    ? NextResponse.json({ fehler: "Abmelden auf allen Geräten fehlgeschlagen. Dieser Browser wurde abgemeldet." }, { status: 503 })
    : NextResponse.redirect(new URL("/", publicBase(request)), 303);
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptionen(), maxAge: 0 });
  res.cookies.set(PIN_COOKIE, "", cookieOptionen(0, "/api/auth"));
  res.headers.set("cache-control", "no-store");
  return res;
}
