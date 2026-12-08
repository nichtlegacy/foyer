import "server-only";
import { z } from "zod";
import { cache } from "./cache";
import { config } from "./config";
import { abruf, leseJson, parallel, QuelleFehler } from "./http";

/**
 * Wünsche aus Seerr (nur lesend, docs/security-design.md → Visibility per page (Seerr)). Gelesen werden Art, TMDB-ID, Status, Zielordner, Datum und bei
 * verfügbaren Titeln der Plex-ratingKey; wer gewünscht hat (`requestedBy`, mit Name und Mail) wird nie übernommen.
 * Titel und Poster kommen je TMDB-ID aus Seerr (24 h zwischengespeichert), das Bild über den eigenen Proxy (/wunschbild).
 */

/** Seerr-Status eines Titels: 2 wartet, 3 in Arbeit, 4 teilweise verfügbar, 5 verfügbar */
export type WunschStand = "wartet" | "arbeit" | "teilweise" | "verfuegbar";

export interface WunschRoh {
  id: number;
  art: "movie" | "tv";
  tmdbId: number;
  stand: WunschStand;
  /** Zielordner der Anfrage ohne Schrägstrich am Ende; null: Seerr nimmt seinen Standard */
  ordner: string | null;
  ratingKey: number | null;
  /** ISO-Zeit der Anfrage */
  am: string;
}

export interface Wunsch extends WunschRoh {
  titel: string;
  jahr: string;
  /** Dateiname des Posters bei TMDB, z. B. „kTOeFV92c3QHJ3bEkT660P7BcWN.jpg“ */
  poster: string | null;
}

const zahl = z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v)));

const anfrageSchema = z.object({
  results: z.array(
    z.object({
      id: z.number(),
      type: z.enum(["movie", "tv"]),
      status: z.number(),
      is4k: z.boolean().default(false),
      rootFolder: z.string().nullable().optional(),
      createdAt: z.string(),
      media: z.object({ tmdbId: z.number(), status: z.number(), ratingKey: zahl }),
    }),
  ),
});

const STAND: Record<number, WunschStand> = { 2: "wartet", 3: "arbeit", 4: "teilweise", 5: "verfuegbar" };

const ohneSchraegstrich = (pfad: string) => (pfad.length > 1 ? pfad.replace(/\/+$/, "") : pfad);

/** Antwort von /api/v1/request → Wünsche ohne Person; ohne 4K und ohne abgelehnte oder gescheiterte Anfragen (Status 3, 4) */
export function liesWuensche(roh: unknown): WunschRoh[] {
  return anfrageSchema
    .parse(roh)
    .results.filter((r) => !r.is4k && r.status !== 3 && r.status !== 4 && STAND[r.media.status])
    .map((r) => ({
      id: r.id,
      art: r.type,
      tmdbId: r.media.tmdbId,
      stand: STAND[r.media.status],
      ordner: r.rootFolder ? ohneSchraegstrich(r.rootFolder) : null,
      ratingKey: r.media.ratingKey,
      am: r.createdAt,
    }));
}

/** Zielordner und Standard aus foyer.yaml, aufgelöst zu Plex-Bibliotheks-IDs */
export interface Zuordnung {
  ordner: ReadonlyMap<string, number>;
  standard: { movie?: number; tv?: number };
  /** Einträge ohne passende Plex-Bibliothek (werden ignoriert) */
  unbekannt: number;
}

/**
 * Zielordner (`seerr.ordner`) und Standard (`seerr.standard`) → Plex-Bibliothek über den Titel, exakt wie bei `bibliotheken`.
 * Es gibt keine festen IDs und keinen Ersatz: was hier fehlt, wird nicht gezeigt.
 */
export function zuordnung(seerr: { ordner: Readonly<Record<string, string>>; standard: { filme?: string; serien?: string } }, bibliotheken: readonly { id: number; name: string }[]): Zuordnung {
  const id = (titel: string | undefined) => (titel === undefined ? undefined : bibliotheken.find((b) => b.name === titel)?.id);
  const ordner = new Map<string, number>();
  let unbekannt = 0;
  for (const [pfad, titel] of Object.entries(seerr.ordner)) {
    const i = id(titel);
    if (i === undefined) unbekannt++;
    else ordner.set(ohneSchraegstrich(pfad), i);
  }
  const standard = { movie: id(seerr.standard.filme), tv: id(seerr.standard.serien) };
  if (seerr.standard.filme !== undefined && standard.movie === undefined) unbekannt++;
  if (seerr.standard.serien !== undefined && standard.tv === undefined) unbekannt++;
  return { ordner, standard, unbekannt };
}

/** Plex-Bibliothek eines Wunsches; null, wenn der Ordner (oder ohne Ordner der Standard dieser Art) nicht zugeordnet ist: dann wird der Wunsch nicht gezeigt */
export const bibliothekVon = (w: Pick<WunschRoh, "art" | "ordner">, z: Zuordnung): number | null => (w.ordner !== null ? z.ordner.get(w.ordner) : z.standard[w.art]) ?? null;

const seerr = () => {
  const c = config();
  if (!c.SEERR_URL || !c.SEERR_KEY) throw new QuelleFehler("Seerr: nicht eingerichtet");
  return { url: c.SEERR_URL, key: c.SEERR_KEY };
};

async function api(pfad: string): Promise<unknown> {
  const s = seerr();
  return leseJson("Seerr", await abruf("Seerr", new URL(pfad, s.url), { headers: { "X-Api-Key": s.key } }, 10_000));
}

const titelSchema = z.object({ title: z.string().optional(), name: z.string().optional(), releaseDate: z.string().optional(), firstAirDate: z.string().optional(), posterPath: z.string().nullable().optional() });

const titel = (art: "movie" | "tv", tmdbId: number) =>
  cache.hole(`seerr:titel:${art}:${tmdbId}`, 24 * 3600_000, async () => {
    const t = titelSchema.parse(await api(`/api/v1/${art}/${tmdbId}`));
    return { titel: t.title ?? t.name ?? "", jahr: (t.releaseDate ?? t.firstAirDate ?? "").slice(0, 4), poster: t.posterPath ? t.posterPath.replace(/^\//, "") : null };
  });

/** Die letzten Wünsche aller (anonym), mit Titel und Poster; 5 min zwischengespeichert. Entdopplung nach der Sichtbarkeitsprüfung in daten.ts. */
export const letzteWuensche = () =>
  cache.hole<Wunsch[]>("seerr:wuensche", 5 * 60_000, async () => {
    const roh = liesWuensche(await api("/api/v1/request?take=40&skip=0&filter=all&sort=added"));
    const mit = await parallel(roh, 6, async (w) => ({ ...w, ...((await titel(w.art, w.tmdbId)).data ?? { titel: "", jahr: "", poster: null }) }));
    return mit.filter((w) => w.titel);
  });

/** Gültiger Dateiname eines TMDB-Posters (nur das, damit der Proxy nichts anderes abfragt) */
export const POSTER_DATEI = /^[A-Za-z0-9]{10,64}\.(jpg|png)$/;

/** Poster über Seerrs eigenen Bild-Cache (TMDB), 300 px breit */
export async function holePoster(datei: string): Promise<Response> {
  if (!POSTER_DATEI.test(datei)) throw new QuelleFehler("Seerr: ungültiges Bild");
  return abruf("Seerr", new URL(`/imageproxy/tmdb/t/p/w300_and_h450_face/${datei}`, seerr().url), {}, 10_000);
}
