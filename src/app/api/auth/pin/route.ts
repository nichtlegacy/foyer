import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { KEIN_CACHE, publicBase } from "@/server/auth-hilfe";
import { sichererPfad } from "@/lib/onboarding";
import { fixtureMode } from "@/server/config";
import { PRODUCT, clientId, pinAbfragen } from "@/server/plex";
import { clientIp, RateLimit } from "@/server/ratelimit";
import { merken } from "@/server/ruecksprung";
import { cookieOptionen, sessionSecret } from "@/server/session";
import { PIN_COOKIE, PIN_TTL_S, erzeugePin } from "@/server/sitzung";

const limit = new RateLimit(10, 10 / 60);
const pinSchema = z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), code: z.string().regex(/^[A-Za-z0-9]{4,64}$/) });

/**
 * Schritt 1 der Plex-Anmeldung: Der Browser hat die PIN bei plex.tv angelegt (damit Plex seine Adresse zeigt, nicht die des
 * Servers) und meldet hier ID und Code. Der Server prüft die PIN einmal bei plex.tv (gibt es sie für diesen Guide?) und
 * merkt sie in einem signierten, kurzlebigen Cookie dieses Browsers, damit nur er sie später abfragen kann; den Token holt
 * weiterhin nur der Server. Antwort: die Adresse der Plex-Anmeldung. `next` (nur Pfade im Guide) reist über die
 * Rücksprungadresse mit, damit /login/fertig nach einer Anmeldung im selben Fenster dorthin weiterleitet.
 */
export async function POST(request: Request) {
  const secret = sessionSecret();
  if (fixtureMode() || !secret) return NextResponse.json({ fehler: "Anmeldung ist nicht eingerichtet" }, { status: 503, headers: KEIN_CACHE });
  if (!limit.erlaubt(clientIp(request.headers))) return NextResponse.json({ fehler: "Zu viele Versuche, bitte kurz warten" }, { status: 429, headers: KEIN_CACHE });
  const pin = pinSchema.safeParse(await request.json().catch(() => null));
  if (!pin.success) return NextResponse.json({ fehler: "PIN fehlt" }, { status: 400, headers: KEIN_CACHE });
  const { id, code } = pin.data;
  try {
    if ((await pinAbfragen(id, code)) === "abgelaufen") return NextResponse.json({ fehler: "PIN unbekannt" }, { status: 400, headers: KEIN_CACHE });
    // Plex leitet nach der Bestätigung hierher (im Popup oder, auf dem Handy, im selben Fenster); die Seite schließt die Anmeldung ab
    const next = sichererPfad(new URL(request.url).searchParams.get("next"));
    // `w` lässt /login/fertig die Anmeldung auch in einem anderen Browser abschließen (server/ruecksprung.ts)
    const w = merken(id, code);
    const zurueck = new URLSearchParams(next ? { next, w } : { w });
    const forward = `${publicBase(request)}/login/fertig?${zurueck}`;
    const authUrl =
      "https://app.plex.tv/auth#?" +
      `clientID=${encodeURIComponent(clientId())}&code=${encodeURIComponent(code)}` +
      `&context%5Bdevice%5D%5Bproduct%5D=${encodeURIComponent(PRODUCT)}&forwardUrl=${encodeURIComponent(forward)}`;
    (await cookies()).set(PIN_COOKIE, erzeugePin({ id, code, w }, secret), cookieOptionen(PIN_TTL_S, "/api/auth"));
    return NextResponse.json({ authUrl }, { headers: KEIN_CACHE });
  } catch {
    return NextResponse.json({ fehler: "Plex ist gerade nicht erreichbar" }, { status: 502, headers: KEIN_CACHE });
  }
}
