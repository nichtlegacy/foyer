import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readCapped } from "./http";
import type { InhaltsFilter } from "@/lib/inhaltsfilter";
import type { Meta } from "./plex";

/**
 * Bild-Proxy (docs/architecture.md → Images). Der Browser nennt eine ratingKey und eine Art, nie einen Pfad.
 * Ausgeliefert werden Bilder für angemeldete Personen nach Prüfung der Bibliothek und des Inhaltsfilters oder der Live-Freigabe.
 * Abruf direkt bei Plex (/photo/:/transcode), der Token steht nur im Header.
 */
export const BREITEN = [150, 300, 600, 1280, 1920] as const;
export const MAX_BYTES = 2 * 1024 * 1024;
export const ERLAUBT = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
const ENDUNG: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };

/** Header: direkt geöffnet keine Skripte, keine Nachladungen */
export const BILD_HEADER = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
};

/**
 * Geschützte Bilder (mit Sitzung) prüft der Browser bei jeder Wiederverwendung neu (no-cache + ETag, meist 304),
 * damit nach einem Kontowechsel im selben Browser kein fremdes Bild aus dem Cache kommt.
 */
const CACHE = "private, no-cache";
export const fehl = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store", ...BILD_HEADER } });
export const bild = (body: BodyInit, type: string, etag: string) =>
  new Response(body, { headers: { "content-type": type, "cache-control": CACHE, etag, ...BILD_HEADER } });
export const unveraendert = (etag: string) => new Response(null, { status: 304, headers: { "cache-control": CACHE, etag, ...BILD_HEADER } });
/** Schwacher Vergleich reicht: der ETag hängt nur vom Plex-Pfad samt Zeitstempel und der Breite ab */
export const passt = (ifNoneMatch: string | null | undefined, etag: string) => !!ifNoneMatch && ifNoneMatch.split(",").some((t) => t.trim().replace(/^W\//, "") === etag);

export interface BildDeps {
  meta: (ratingKey: string) => Promise<Meta | null>;
  /** Verbirgt Plex diese Person das Objekt wegen ihres Inhaltsfilters? Wirft, wenn das nicht feststellbar ist. */
  verborgen: (m: Meta, filter: InhaltsFilter) => Promise<boolean>;
  /** Gibt „Gerade läuft“ diesen Titel für jede angemeldete Person frei? Nur mit `live.alleStreams: true` (live.ts → laeuftGerade); im Standard immer false, dann gilt die normale Prüfung. `frei`: nur Titel aus diesen Bibliotheken (laut Plex), `null` = keine Einschränkung */
  laeuft?: (ratingKey: string) => Promise<{ frei: ReadonlySet<number> | null; gilt?: () => boolean } | false>;
  /** Holt das Bild bei Plex (Token nur im Header) */
  hole: (pfad: string, breite: number, hoehe: number) => Promise<Response>;
  cacheDir: string;
  /** Budget des Datei-Caches in Bytes; darüber werden die ältesten Dateien gelöscht */
  cacheMaxBytes: number;
}

export interface BildAnfrage {
  ratingKey: string;
  art: string;
  w: string | null;
  /** Freigegebene, in Foyer sichtbare Bibliotheken der Sitzung */
  libs: number[];
  /** Inhaltsfilter der Sitzung */
  filter: InhaltsFilter;
  /** If-None-Match des Browsers */
  ifNoneMatch?: string | null;
}

const laufend = new Map<string, Promise<{ body: Uint8Array<ArrayBuffer>; type: string } | null>>();
let frei = 6;
const warten: (() => void)[] = [];
/** Höchstens 6 gleichzeitige Abrufe bei Plex */
async function mitPlatz<T>(fn: () => Promise<T>): Promise<T> {
  if (frei === 0) await new Promise<void>((r) => warten.push(r));
  else frei--;
  try {
    return await fn();
  } finally {
    const n = warten.shift();
    if (n) n();
    else frei++;
  }
}

async function ausDatei(dir: string, schluessel: string): Promise<{ body: Uint8Array<ArrayBuffer>; type: string } | null> {
  for (const [type, ext] of Object.entries(ENDUNG)) {
    try {
      const b = await readFile(join(/*turbopackIgnore: true*/ dir, `${schluessel}.${ext}`));
      return { body: new Uint8Array(b), type };
    } catch {}
  }
  return null;
}

let schreibZaehler = 0;
let raeumtAuf = false;

async function inDatei(dir: string, schluessel: string, body: Uint8Array, type: string, maxBytes: number) {
  try {
    await mkdir(/*turbopackIgnore: true*/ dir, { recursive: true, mode: 0o700 });
    const ziel = join(/*turbopackIgnore: true*/ dir, `${schluessel}.${ENDUNG[type]}`);
    const tmp = `${ziel}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, body);
    await rename(tmp, ziel);
  } catch {
    // Datei-Cache ist nur Beschleunigung
  }
  if (schreibZaehler++ % 50 === 0) void raeumeAuf(dir, maxBytes);
}

/**
 * Hält den Datei-Cache unter dem Budget: löscht die ältesten Dateien, bis 80 % erreicht sind.
 * ponytail: nach Schreibzeit statt letztem Zugriff (atime ist oft abgeschaltet); reicht, weil oft gezeigte Bilder schnell wiederkommen.
 */
export async function raeumeAuf(dir: string, maxBytes: number) {
  if (raeumtAuf) return;
  raeumtAuf = true;
  try {
    const namen = await readdir(/*turbopackIgnore: true*/ dir);
    const dateien = (await Promise.all(namen.map(async (n) => stat(join(/*turbopackIgnore: true*/ dir, n)).then((s) => ({ n, groesse: s.size, zeit: s.mtimeMs }), () => null)))).filter((x) => x !== null);
    let summe = dateien.reduce((a, f) => a + f.groesse, 0);
    if (summe <= maxBytes) return;
    for (const f of dateien.sort((a, b) => a.zeit - b.zeit)) {
      if (summe <= maxBytes * 0.8) break;
      await unlink(join(/*turbopackIgnore: true*/ dir, f.n)).catch(() => {});
      summe -= f.groesse;
    }
  } catch {
    // Verzeichnis fehlt oder ist nicht lesbar: nichts zu tun
  } finally {
    raeumtAuf = false;
  }
}

export async function bildAntwort(a: BildAnfrage, d: BildDeps): Promise<Response> {
  if (!/^\d{1,9}$/.test(a.ratingKey) || (a.art !== "poster" && a.art !== "art")) return fehl(404);
  const w = a.w === null ? 300 : Number(a.w);
  if (!(BREITEN as readonly number[]).includes(w) || String(w) !== (a.w ?? "300")) return fehl(404);
  // Die Live-Freigabe (nur mit `live.alleStreams`) ist die Ausnahme und wird erst gefragt, wenn die normale Prüfung nicht reicht: so wartet
  // ein regulär freigegebenes Bild nie auf Tautulli. Sie gilt auch, wenn alle freigegebenen Bibliotheken ausgeblendet sind.
  const live = async () => (await d.laeuft?.(a.ratingKey).catch(() => false as const)) || false;
  let laeuft: Awaited<ReturnType<typeof live>> = false;
  if (a.libs.length === 0 && !(laeuft = await live())) return fehl(404);
  let m: Meta | null;
  try {
    m = await d.meta(a.ratingKey);
  } catch {
    return fehl(502);
  }
  if (!m) return fehl(404);
  // Vor ETag und 304: ein Titel, den Plex der Person verbirgt, bekommt nie ein Bild, auch nicht aus ihrem Browser-Cache bestätigt
  let regulaer = a.libs.includes(m.bibliothek);
  let unklar = false;
  if (regulaer) {
    try {
      regulaer = !(await d.verborgen(m, a.filter));
    } catch {
      regulaer = false;
      unklar = true;
    }
  }
  if (!regulaer) {
    if (a.libs.length > 0) laeuft = await live();
    if (!laeuft) return fehl(unklar ? 502 : 404);
    // Die Live-Freigabe stützt sich auf die Bibliothek aus Tautulli; maßgeblich ist die aus Plex: ausgeblendet oder unbekannt bleibt ohne Bild
    if (laeuft.frei && !laeuft.frei.has(m.bibliothek)) return fehl(404);
  }
  // Nur über die Live-Freigabe erlaubt: schaltet der Betreiber sie ab, während das Bild noch gelesen oder geholt wird, geht es nicht mehr hinaus
  const weiterFrei = () => regulaer || (laeuft !== false && laeuft.gilt?.() !== false);
  const pfad = a.art === "poster" ? m.thumb : m.art;
  if (!pfad) return fehl(404);
  const h = a.art === "poster" ? Math.round(w * 1.5) : Math.round((w * 9) / 16);
  // Zeitstempel im Plex-Pfad: ein neues Poster ergibt einen neuen Eintrag
  const schluessel = createHash("sha256").update(`${a.ratingKey}|${a.art}|${w}|${pfad}`).digest("hex");
  const etag = `"${schluessel.slice(0, 32)}"`;
  if (passt(a.ifNoneMatch, etag)) return weiterFrei() ? unveraendert(etag) : fehl(404);
  const treffer = await ausDatei(d.cacheDir, schluessel);
  if (treffer) return weiterFrei() ? bild(treffer.body, treffer.type, etag) : fehl(404);
  let job = laufend.get(schluessel);
  if (!job) {
    job = mitPlatz(async () => {
      try {
        const res = await d.hole(pfad, w, h);
        const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (!res.ok || !ERLAUBT.includes(type)) {
          await res.body?.cancel();
          return null;
        }
        const body = await readCapped(res, MAX_BYTES);
        if (!body) return null;
        await inDatei(d.cacheDir, schluessel, body, type, d.cacheMaxBytes);
        return { body, type };
      } catch {
        return null;
      }
    }).finally(() => laufend.delete(schluessel));
    laufend.set(schluessel, job);
  }
  const r = await job;
  if (!weiterFrei()) return fehl(404);
  return r ? bild(r.body, r.type, etag) : fehl(502);
}
