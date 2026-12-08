import "server-only";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { bild, bildAntwort, ERLAUBT, fehl, MAX_BYTES, passt, unveraendert, type BildDeps } from "./bilder-kern";
import { cache } from "./cache";
import { QuelleFehler } from "./http";
import { abruf, readCapped } from "./http";
import { config, fixtureMode } from "./config";
import { meta as plexMeta } from "./plex";
import { metaVerborgen } from "./sichtbarkeit";
import { keinFilter } from "@/lib/inhaltsfilter";
import { alleStreamsAn } from "@/lib/live";
import { avatarUrl } from "./tautulli";
import { clientIp, RateLimit } from "./ratelimit";
import { fremderAvatarErlaubt, freigegebeneIds, ownerId } from "./admin-zugriff";
import { getSession, type Session } from "./session";
import { holePoster, POSTER_DATEI } from "./seerr";
import { wuensche } from "./daten";
import { instanz } from "./instanz";
import { laeuftGerade } from "./live";
import { dienste } from "./dienste";
import { sichtbare } from "./bibliotheken";

/** Verdrahtung des Bild-Proxys (bilder-kern.ts) mit Plex, Sitzung und Rate-Begrenzung. */
const limit = new RateLimit(200, 10);

const echteDeps = (session: Session): BildDeps => ({
  meta: (rk) => plexMeta(rk, !keinFilter(session.filter)),
  verborgen: metaVerborgen,
  laeuft: laeuftGerade,
  hole: (pfad, breite, hoehe) => {
    const u = new URL("/photo/:/transcode", config().PLEX_URL);
    u.search = new URLSearchParams({ width: String(breite), height: String(hoehe), minSize: "1", upscale: "1", url: pfad }).toString();
    return abruf("Plex", u, { headers: { "X-Plex-Token": config().PLEX_TOKEN } }, 10_000);
  },
  cacheDir: config().FOYER_CACHE_DIR ?? join(tmpdir(), "foyer-cache"),
  cacheMaxBytes: config().FOYER_CACHE_MAX_MB * 1024 * 1024,
});

export async function bildFuerAnfrage(request: Request, ratingKey: string, art: string): Promise<Response> {
  if (fixtureMode()) return fehl(404);
  if (!limit.erlaubt(clientIp(request.headers))) return new Response(null, { status: 429, headers: { "retry-after": "10" } });
  const session = await getSession();
  if (!session?.libs.length) return fehl(404);
  const w = new URL(request.url).searchParams.get("w");
  try {
    // Mit `live.alleStreams` und Ausblendungen zählt auch hier nur der frische Stand der Bibliotheken (wie in live-freigabe.ts): sonst gäbe
    // die normale Prüfung aus dem bis zu 1 h alten Stand ein Bild frei, das die Live-Freigabe wegen einer Umbenennung in Plex schon ablehnt
    const i = instanz();
    const sicht = await sichtbare(session, alleStreamsAn(i.live) && i.bibliotheken.some((b) => b.ausblenden));
    return await bildAntwort({ ratingKey, art, w, libs: sicht.map((b) => b.id), filter: session.filter, ifNoneMatch: request.headers.get("if-none-match") }, echteDeps(session));
  } catch {
    return fehl(502);
  }
}

/** Avatar: die angemeldete Person sieht ihr eigenes, der Admin (Owner) die der Personen mit Freigabe; die plex.tv-URL bleibt auf dem Server */
export async function avatarFuerAnfrage(request: Request, id: string): Promise<Response> {
  if (fixtureMode()) return fehl(404);
  if (!limit.erlaubt(clientIp(request.headers))) return new Response(null, { status: 429, headers: { "retry-after": "10" } });
  const session: Session | null = await getSession();
  if (!session) return fehl(404);
  const eigenes = String(session.plexId) === id;
  if (!eigenes && !fremderAvatarErlaubt(session, await ownerId(), id, await freigegebeneIds())) return fehl(404);
  const plexId = Number(id);
  // Bild 1 h im Arbeitsspeicher, damit nicht jeder Seitenaufruf bei plex.tv nachfragt. Berechtigt wurde oben geprüft.
  const q = await cache.hole(`avatar:${plexId}`, 3600_000, async () => {
    const u = await avatarUrl(plexId);
    if (!u.data) throw new QuelleFehler("Avatar: keine Adresse");
    const res = await abruf("plex.tv", u.data, {}, 10_000);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!res.ok || !ERLAUBT.includes(type)) {
      await res.body?.cancel();
      throw new QuelleFehler("Avatar: kein Bild");
    }
    const body = await readCapped(res, MAX_BYTES);
    if (!body) throw new QuelleFehler("Avatar: zu groß");
    return { body, type, etag: `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"` };
  });
  if (!q.data) return fehl(404);
  if (passt(request.headers.get("if-none-match"), q.data.etag)) return unveraendert(q.data.etag);
  return bild(q.data.body, q.data.type, q.data.etag);
}

/**
 * Poster eines Wunsches aus Seerr (/wunschbild/<datei>): nur angemeldet und nur Dateien, die diese Person gerade in
 * „Zuletzt gewünscht“ sieht, damit der Proxy kein allgemeiner Weg zu TMDB wird. 24 h im Arbeitsspeicher.
 */
export async function wunschbildFuerAnfrage(request: Request, datei: string): Promise<Response> {
  // Ohne Seerr gibt es keine Wunschbilder, auch keine Abfrage bei Seerr
  if (fixtureMode() || !dienste().seerr) return fehl(404);
  if (!limit.erlaubt(clientIp(request.headers))) return new Response(null, { status: 429, headers: { "retry-after": "10" } });
  const session = await getSession();
  if (!session || !POSTER_DATEI.test(datei)) return fehl(404);
  // Nur Poster, die diese Person in „Zuletzt gewünscht“ sieht: gleiche Prüfung (Bibliotheken, Inhaltsfilter) wie die Liste, vor Cache und ETag
  const sichtbar = await wuensche(session).catch(() => null);
  if (!sichtbar?.data?.some((w) => w.poster === `/wunschbild/${datei}`)) return fehl(404);
  const q = await cache.hole(`wunschbild:${datei}`, 24 * 3600_000, async () => {
    const res = await holePoster(datei);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase().replace("image/jpg", "image/jpeg");
    if (!res.ok || !ERLAUBT.includes(type)) {
      await res.body?.cancel();
      throw new QuelleFehler("Seerr: kein Bild");
    }
    const body = await readCapped(res, MAX_BYTES);
    if (!body) throw new QuelleFehler("Seerr: Bild zu groß");
    return { body, type, etag: `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"` };
  });
  if (!q.data) return fehl(502);
  if (passt(request.headers.get("if-none-match"), q.data.etag)) return unveraendert(q.data.etag);
  return bild(q.data.body, q.data.type, q.data.etag);
}
