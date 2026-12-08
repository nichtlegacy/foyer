import "server-only";
import { z } from "zod";
import { cache } from "./cache";
import { config } from "./config";
import type { Abspielung } from "@/lib/admin";
import type { Medium } from "@/lib/inhaltsfilter";
import { abruf, begrenzt, leseJson, QuelleFehler } from "./http";

/**
 * Tautulli, nur lesende Kommandos per POST-Formular: der Schlüssel steht so in keiner URL.
 * Erfolg heißt HTTP 200 und response.result == "success".
 */
const KOMMANDOS = new Set([
  "get_history",
  "get_stream_data",
  "get_plays_by_date",
  "get_plays_by_dayofweek",
  "get_plays_by_hourofday",
  "get_plays_per_month",
  "get_plays_by_stream_type",
  "get_plays_by_source_resolution",
  "get_home_stats",
  "get_libraries",
  "get_user",
  "get_users_table",
  "get_activity",
  "get_libraries_table",
  "get_library_media_info",
]);

/** Gleichzeitige Abfragen an Tautulli (Grund: `begrenzt` in http.ts) */
const platz = begrenzt(2);

export async function tautulli(cmd: string, params: Record<string, string | number> = {}, timeoutMs = 15_000): Promise<unknown> {
  if (!KOMMANDOS.has(cmd)) throw new Error("Kommando nicht erlaubt");
  const body = new URLSearchParams({ apikey: config().TAUTULLI_KEY, cmd });
  for (const [k, v] of Object.entries(params)) body.set(k, String(v));
  // Timeout und Lesen laufen erst, wenn ein Platz frei ist
  const antwort = await platz(async () => leseJson("Tautulli", await abruf("Tautulli", new URL("/api/v2", config().TAUTULLI_URL), { method: "POST", body }, timeoutMs)));
  const j = z.object({ response: z.object({ result: z.string(), data: z.unknown() }) }).safeParse(antwort);
  if (!j.success || j.data.response.result !== "success") throw new QuelleFehler("Tautulli: Abfrage fehlgeschlagen");
  return j.data.response.data;
}

/** Tautulli liefert Zahlen mal als Zahl, mal als String, mal leer */
const zahl = z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v)));
const text = z.union([z.string(), z.number(), z.null()]).optional().transform((v) => (v == null || v === "" ? "" : String(v)));

/**
 * get_history schneidet bei `length` stillschweigend ab (die ältesten Zeilen fehlen). `recordsFiltered` ist die echte Zahl:
 * ist sie größer als die gelieferten Zeilen, kommt einmal je Quelle eine Warnung ins Log (nur Zahlen).
 */
const gewarnt = new Set<string>();
export function warneBeiAbschneiden(roh: unknown, quelle: string, grenze: number): void {
  const r = z.object({ recordsFiltered: zahl, data: z.array(z.unknown()) }).safeParse(roh);
  if (!r.success || r.data.recordsFiltered === null || r.data.recordsFiltered <= r.data.data.length || gewarnt.has(quelle)) return;
  gewarnt.add(quelle);
  console.warn(`[tautulli] ${quelle}: ${r.data.data.length} of ${r.data.recordsFiltered} rows (limit ${grenze}), the oldest are missing`);
}

// --- Verlauf und Stream-Daten ---------------------------------------------------

const historySchema = z.object({
  data: z.array(
    z.object({
      row_id: z.number(),
      started: zahl,
      player: text,
      product: text,
      platform: text,
      media_type: text,
      rating_key: zahl,
      grandparent_rating_key: zahl,
      full_title: text,
      title: text,
      grandparent_title: text,
    }),
  ),
});

export interface Wiedergabe {
  rowId: number;
  /** Unix-Sekunden */
  start: number;
  player: string;
  produkt: string;
  plattform: string;
  /** Serienname bei Folgen, sonst Titel */
  titel: string;
  vollerTitel: string;
  /** Art des Titels für den Inhaltsfilter: Film, Serie (bei Folgen) oder Musik; unbekannt: null */
  medium: Medium | null;
  /** ratingKey des Films bzw. der Serie (bei Folgen die Serie), für den Inhaltsfilter */
  titelKey: number | null;
}

const MEDIUM: Record<string, Medium> = { movie: "movie", episode: "show", track: "artist" };

/** Wiedergaben einer Person der letzten `tage` Tage, neueste zuerst. Zwischenspeicher 10 min je Person. */
export const verlauf = (plexId: number, tage = 90) =>
  cache.hole<Wiedergabe[]>(`tautulli:verlauf:${plexId}:${tage}`, 10 * 60_000, async () => {
    const after = new Date(Date.now() - tage * 86400_000).toISOString().slice(0, 10);
    const roh = await tautulli("get_history", { user_id: plexId, after, length: 3000, grouping: 0, order_column: "date", order_dir: "desc" });
    warneBeiAbschneiden(roh, "history per person", 3000);
    const d = historySchema.parse(roh);
    return d.data.map((r) => ({
      rowId: r.row_id,
      start: r.started ?? 0,
      player: r.player,
      produkt: r.product,
      plattform: r.platform,
      titel: (r.media_type === "episode" ? r.grandparent_title : r.title) || r.full_title,
      vollerTitel: r.full_title || r.title,
      medium: MEDIUM[r.media_type] ?? null,
      titelKey: r.media_type === "movie" ? r.rating_key : r.grandparent_rating_key,
    }));
  });

const streamSchema = z.looseObject({
  video_decision: text,
  audio_decision: text,
  video_codec: text,
  video_full_resolution: text,
  stream_video_codec: text,
  stream_video_full_resolution: text,
  audio_codec: text,
  audio_channels: zahl,
  stream_audio_codec: text,
  stream_audio_channels: zahl,
});

export interface StreamDaten {
  videoEntscheidung: string;
  tonEntscheidung: string;
  videoCodec: string;
  videoAufloesung: string;
  streamVideoCodec: string;
  streamVideoAufloesung: string;
  tonCodec: string;
  tonKanaele: number | null;
  streamTonCodec: string;
  streamTonKanaele: number | null;
}

/** Stream-Daten einer Wiedergabe. Sie ändern sich nicht mehr, deshalb lange im Speicher (7 Tage, nach Zeitlimit-Fehlern 30 s Sperre). */
export const streamDaten = (rowId: number) =>
  cache.hole<StreamDaten | null>(`tautulli:stream:${rowId}`, 7 * 86400_000, async () => {
    const raw = await tautulli("get_stream_data", { row_id: rowId }, 8_000);
    const s = streamSchema.safeParse(raw);
    // Wiedergaben ohne Stream-Daten (leere Antwort) bleiben als null im Speicher
    if (!s.success || !s.data.video_decision) return null;
    const d = s.data;
    return {
      videoEntscheidung: d.video_decision,
      tonEntscheidung: d.audio_decision,
      videoCodec: d.video_codec,
      videoAufloesung: d.video_full_resolution,
      streamVideoCodec: d.stream_video_codec,
      streamVideoAufloesung: d.stream_video_full_resolution,
      tonCodec: d.audio_codec,
      tonKanaele: d.audio_channels,
      streamTonCodec: d.stream_audio_codec,
      streamTonKanaele: d.stream_audio_channels,
    };
  });

// --- Statistik --------------------------------------------------------------------

const datumSchema = z.object({ categories: z.array(z.string()), series: z.array(z.object({ name: z.string(), data: z.array(z.number().nullable()) })) });

export type Tagesreihe = z.infer<typeof datumSchema>;

/** Wiedergaben je Tag (30 Tage). Ohne plexId der ganze Server. */
export const wiedergabenProTag = (plexId?: number) =>
  cache.hole<Tagesreihe>(`tautulli:plays-by-date:${plexId ?? "alle"}`, plexId ? 10 * 60_000 : 15 * 60_000, async () =>
    datumSchema.parse(await tautulli("get_plays_by_date", { time_range: 30, ...(plexId ? { user_id: plexId } : {}) })),
  );

/** Haltezeit der persönlichen Statistik: 15 min für 30 Tage (auch die 60 Tage fürs Vergleichen), 6 h für 365 Tage (docs/statistics.md) */
const statistikTtl = (tage: number) => (tage <= 60 ? 15 * 60_000 : 6 * 3600_000);

/** Kommandos mit Reihen je Tag, Wochentag, Stunde oder Monat (alle liefern categories und series) */
export type ReihenKommando = "get_plays_by_date" | "get_plays_by_dayofweek" | "get_plays_by_hourofday" | "get_plays_per_month" | "get_plays_by_stream_type" | "get_plays_by_source_resolution";

/** `user_id` nur, wenn es um eine Person geht; null heißt der ganze Server (Statistik „Server“, anonym) */
const person = (plexId: number | null): Record<string, number> => (plexId === null ? {} : { user_id: plexId });

/**
 * Eine Reihe für genau eine Person oder (null) den ganzen Server. `plexId` kommt immer aus der Sitzung, nie aus einer URL.
 * `zeitraum` sind Tage, bei get_plays_per_month Monate; `achse` Wiedergaben oder Sekunden.
 */
export const reiheDerPerson = (kommando: ReihenKommando, plexId: number | null, zeitraum: number, achse: "plays" | "duration" = "plays") =>
  cache.hole<Tagesreihe>(`tautulli:${kommando}:${plexId ?? "alle"}:${zeitraum}:${achse}`, statistikTtl(zeitraum), async () =>
    liesReihe(await tautulli(kommando, { time_range: zeitraum, ...person(plexId), y_axis: achse })),
  );

const eigeneSchema = z.array(
  z.object({
    stat_id: z.string(),
    rows: z
      .array(z.looseObject({ title: text, rating_key: zahl, section_id: zahl, section_type: text, total_plays: zahl, total_duration: zahl, platform: text }))
      .default([]),
  }),
);

export interface RangZeile {
  titel: string;
  ratingKey: number | null;
  /** Plex-Bibliothek (Bild-Proxy und Sichtbarkeit) */
  bibliothek: number | null;
  plays: number;
  sekunden: number;
}

export interface EigeneTops {
  serien: RangZeile[];
  filme: RangZeile[];
  /** Wiedergaben je Bibliothek; `art` nach Plex (movie, show, artist) */
  bibliotheken: { id: number; art: string; plays: number }[];
  plattformen: { plattform: string; plays: number }[];
}

/**
 * Top-Serien, Top-Filme, Bibliotheken und Plattformen einer Person (get_home_stats mit user_id).
 * Von get_home_stats werden nur diese vier Ranglisten gelesen; `top_users` und Namen kommen nie in die Antwort.
 */
export const eigeneTops = (plexId: number | null, tage: number) =>
  cache.hole<EigeneTops>(`tautulli:eigene-tops:${plexId ?? "alle"}:${tage}`, statistikTtl(tage), async () =>
    liesTops(await tautulli("get_home_stats", { time_range: tage, ...person(plexId), stats_type: "plays", stats_count: 30 })),
  );

/** Antwort von get_home_stats → die vier Ranglisten, ohne Namen */
export function liesTops(roh: unknown): EigeneTops {
  const stats = eigeneSchema.parse(roh);
  const rows = (id: string) => stats.find((s) => s.stat_id === id)?.rows ?? [];
  const rang = (r: ReturnType<typeof rows>): RangZeile[] => r.map((x) => ({ titel: x.title, ratingKey: x.rating_key, bibliothek: x.section_id, plays: x.total_plays ?? 0, sekunden: x.total_duration ?? 0 }));
  return {
    serien: rang(rows("top_tv")),
    filme: rang(rows("top_movies")),
    bibliotheken: rows("top_libraries").filter((x) => x.section_id !== null).map((x) => ({ id: x.section_id!, art: x.section_type, plays: x.total_plays ?? 0 })),
    plattformen: rows("top_platforms").filter((x) => x.platform).map((x) => ({ plattform: x.platform, plays: x.total_plays ?? 0 })),
  };
}

const eigenerVerlaufSchema = z.object({
  data: z.array(z.object({ started: zahl, duration: zahl, media_type: text, rating_key: zahl, grandparent_rating_key: zahl, title: text, grandparent_title: text, full_title: text, transcode_decision: text, platform: text })),
});

/** Eine Wiedergabe der eigenen Person für Heatmap und Momente */
export interface Schau {
  /** Unix-Sekunden */
  start: number;
  sekunden: number;
  /** "movie", "episode", "track" */
  art: string;
  ratingKey: number | null;
  serieKey: number | null;
  titel: string;
  serie: string;
  /** "direct play", "copy" (Direct Stream) oder "transcode"; fehlt in alten Aufnahmen */
  entscheidung?: string;
  /** Plattform des Players (Chrome, tvOS …), nie der Gerätename */
  plattform?: string;
}

/**
 * Eigene Wiedergaben der letzten `tage` Tage, zusammengefasst wie in Tautulli (grouping 1), neueste zuerst.
 * ponytail: feste Grenze (Person 10.000, Server 50.000 Zeilen: weit über dem, was eine Person oder ein Server im Auswertungszeitraum erreicht);
 * bei mehr fehlen die ältesten, das steht dann einmal im Log (warneBeiAbschneiden). Seitenweise lesen, falls das je vorkommt.
 */
export const eigeneWiedergaben = (plexId: number | null, tage: number) =>
  cache.hole<Schau[]>(`tautulli:eigene-schau:${plexId ?? "alle"}:${tage}`, statistikTtl(tage), async () => {
    const after = new Date(Date.now() - tage * 86400_000).toISOString().slice(0, 10);
    const grenze = plexId === null ? 50_000 : 10_000;
    const roh = await tautulli("get_history", { ...person(plexId), after, length: grenze, grouping: 1, order_column: "date", order_dir: "desc" }, 30_000);
    warneBeiAbschneiden(roh, plexId === null ? "watch history, server" : "watch history per person", grenze);
    return liesSchau(roh);
  }, { timeoutMs: 40_000 });

/** Antwort von get_history → Wiedergaben mit den Feldern, die die Statistik braucht (kein Name, keine IP) */
export const liesSchau = (roh: unknown): Schau[] =>
  eigenerVerlaufSchema
    .parse(roh)
    .data.filter((r) => r.started !== null)
    .map((r) => ({ start: r.started!, sekunden: r.duration ?? 0, art: r.media_type, ratingKey: r.rating_key, serieKey: r.grandparent_rating_key, titel: r.title || r.full_title, serie: r.grandparent_title, entscheidung: r.transcode_decision || undefined, plattform: r.platform || undefined }));

/** Antwort der Reihen-Kommandos (Tag, Wochentag, Stunde, Monat, Stream-Art) */
export const liesReihe = (roh: unknown): Tagesreihe => datumSchema.parse(roh);

const homeSchema = z.array(
  z.object({
    stat_id: z.string(),
    rows: z.array(z.looseObject({ title: text, rating_key: zahl, section_id: zahl, users_watched: zahl, total_plays: zahl, total_duration: zahl, media_type: text })).default([]),
  }),
);

export interface BeliebtZeile {
  titel: string;
  ratingKey: number;
  bibliothek: number | null;
  personen: number;
  plays: number;
  /** Geschaute Zeit in Sekunden */
  sekunden: number;
}

const BELIEBT_STATS = new Set(["popular_movies", "popular_tv", "top_movies", "top_tv"]);

/**
 * Meistgeschaute Filme und Serien der letzten 30 Tage (30 min): nach Personen (popular_*), Wiedergaben und Spielzeit (top_*).
 * Zwei Abfragen, weil Tautulli top_* je nach stats_type anders sortiert; Zeilen je Titel zusammengeführt. Namen aus Tautulli werden nie übernommen.
 */
export const beliebtRoh = () =>
  cache.hole<BeliebtZeile[]>("tautulli:beliebt", 30 * 60_000, async () => {
    const [plays, dauer] = await Promise.all(
      (["plays", "duration"] as const).map(async (t) => homeSchema.parse(await tautulli("get_home_stats", { time_range: 30, stats_type: t, stats_count: 20 }))),
    );
    const zeilen = new Map<number, BeliebtZeile>();
    for (const r of [...plays, ...dauer].filter((s) => BELIEBT_STATS.has(s.stat_id)).flatMap((s) => s.rows)) {
      if (!r.rating_key || !r.title) continue;
      const z = zeilen.get(r.rating_key) ?? { titel: r.title, ratingKey: r.rating_key, bibliothek: r.section_id, personen: 0, plays: 0, sekunden: 0 };
      z.personen = Math.max(z.personen, r.users_watched ?? 0);
      z.plays = Math.max(z.plays, r.total_plays ?? 0);
      z.sekunden = Math.max(z.sekunden, r.total_duration ?? 0);
      zeilen.set(r.rating_key, z);
    }
    return [...zeilen.values()];
  });

const librariesSchema = z.array(z.looseObject({ section_id: zahl, count: zahl, child_count: zahl }));

/** Anzahlen je Bibliothek (1 h): Titel und Folgen */
export const bibliothekZahlen = () =>
  cache.hole<Record<number, { anzahl: number; kinder: number | null }>>("tautulli:libraries", 3600_000, async () => {
    const l = librariesSchema.parse(await tautulli("get_libraries"));
    return Object.fromEntries(l.filter((x) => x.section_id !== null).map((x) => [x.section_id!, { anzahl: x.count ?? 0, kinder: x.child_count }]));
  });

const userSchema = z.looseObject({ user_thumb: text });

/** Nur https-Adressen von plex.tv gelten als Profilbild; Tautulli liefert sonst z. B. einen relativen Pfad auf sein Standardbild. */
function plexBild(t: string): string | null {
  try {
    const u = new URL(t);
    return u.protocol === "https:" && (u.hostname === "plex.tv" || u.hostname.endsWith(".plex.tv")) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Avatar-URL der Person bei Tautulli (stammt von plex.tv), nur gültig für https und plex.tv. 1 h. */
export const avatarUrl = (plexId: number) =>
  cache.hole<string | null>(`tautulli:avatar:${plexId}`, 3600_000, async () => plexBild(userSchema.parse(await tautulli("get_user", { user_id: plexId })).user_thumb));

// --- Verwaltung (/admin, nur lesend) -----------------------------------------------

const alleHistorySchema = z.object({
  data: z.array(
    z.object({
      user_id: zahl,
      started: zahl,
      platform: text,
      transcode_decision: text,
      play_duration: zahl,
      media_type: text,
      title: text,
      grandparent_title: text,
      media_index: zahl,
      parent_media_index: zahl,
      rating_key: zahl,
      grandparent_rating_key: zahl,
      product: text,
      player: text,
    }),
  ),
});

/** Wiedergabe mit dem, was „Zuletzt“ in der Verwaltung braucht */
export interface AbspielungMehr extends Abspielung {
  /** "movie", "episode", "track" … */
  typ: string;
  /** Film, Folge oder Track */
  titel: string;
  /** Serie bei Folgen, sonst leer */
  serie: string;
  staffel: number | null;
  folge: number | null;
  key: number | null;
  serieKey: number | null;
  produkt: string;
  player: string;
}

/**
 * Wiedergaben aller Personen der letzten `tage` Tage (10 min): Person, Zeit, Dauer, Plattform, Entscheidung, Titel und Gerät, keine Adressen.
 * ponytail: eine Abfrage mit höchstens 10000 Zeilen (aktuell rund 900 in 30 Tagen); bei mehr fehlen die ältesten, dann seitenweise lesen.
 */
export const verlaufAlle = (tage = 30) =>
  cache.hole<AbspielungMehr[]>(`tautulli:verlauf-alle:${tage}`, 10 * 60_000, async () => {
    const after = new Date(Date.now() - tage * 86400_000).toISOString().slice(0, 10);
    const roh = await tautulli("get_history", { after, length: 10000, grouping: 0, order_column: "date", order_dir: "desc" }, 30_000);
    warneBeiAbschneiden(roh, "history of everyone", 10000);
    const d = alleHistorySchema.parse(roh);
    return d.data
      .filter((r) => r.user_id !== null && r.started !== null)
      .map((r) => ({
        userId: r.user_id!,
        start: r.started!,
        plattform: r.platform,
        entscheidung: r.transcode_decision,
        dauer: r.play_duration ?? 0,
        typ: r.media_type,
        titel: r.title,
        serie: r.grandparent_title,
        staffel: r.parent_media_index,
        folge: r.media_index,
        key: r.rating_key,
        serieKey: r.grandparent_rating_key,
        produkt: r.product,
        player: r.player,
      }));
  }, { timeoutMs: 40_000 });

const tabelleSchema = z.object({
  data: z.array(
    z.looseObject({
      user_id: zahl,
      friendly_name: text,
      username: text,
      title: text,
      last_seen: zahl,
      user_thumb: text,
      plays: zahl,
      duration: zahl,
      last_played: text,
      media_type: text,
      media_index: zahl,
      parent_media_index: zahl,
      thumb: text,
      platform: text,
      player: text,
    }),
  ),
});

export interface TautulliPerson {
  id: number;
  /** Name in Tautulli (Standard: der Benutzername), Name im Plex-Konto (oft leer), Benutzername */
  friendly: string;
  titel: string;
  benutzer: string;
  /** Unix-Sekunden, null: nie gesehen */
  zuletztGesehen: number | null;
  /** Es gibt ein echtes Profilbild bei plex.tv (die Adresse bleibt auf dem Server) */
  avatar: boolean;
  /** Alle Wiedergaben und gesehene Sekunden seit Beginn der Aufzeichnung */
  plays: number;
  sekunden: number;
  /** Letzte Wiedergabe, falls sie älter als der geladene Verlauf ist. Titel bei Folgen: „Serie - Folge“ */
  letzte: { titel: string; typ: string; staffel: number | null; folge: number | null; key: number | null; plattform: string; player: string } | null;
}

/** Personen mit Namen, Summen und letzter Wiedergabe (10 min). E-Mail, IP und Bildadresse werden nicht übernommen. */
export const personen = () =>
  cache.hole<TautulliPerson[]>("tautulli:personen", 10 * 60_000, async () => {
    const d = tabelleSchema.parse(await tautulli("get_users_table", { length: 500, order_column: "last_seen", order_dir: "desc" }));
    return d.data
      .filter((u) => u.user_id !== null)
      .map((u) => ({
        id: u.user_id!,
        friendly: u.friendly_name,
        titel: u.title,
        benutzer: u.username,
        zuletztGesehen: u.last_seen,
        avatar: plexBild(u.user_thumb) !== null,
        plays: u.plays ?? 0,
        sekunden: u.duration ?? 0,
        letzte: u.last_played
          ? {
              titel: u.last_played,
              typ: u.media_type,
              staffel: u.parent_media_index,
              folge: u.media_index,
              // /library/metadata/<key>/thumb/…: bei Folgen das Bild der Serie
              key: Number(/^\/library\/metadata\/(\d+)\//.exec(u.thumb)?.[1]) || null,
              plattform: u.platform,
              player: u.player,
            }
          : null,
      }));
  });

const aktivitaetSchema = z.looseObject({ stream_count: zahl });

/** Anzahl der Streams, die gerade laufen (30 s) */
export const streamsJetzt = () =>
  cache.hole<number>("tautulli:streams-jetzt", 30_000, async () => aktivitaetSchema.parse(await tautulli("get_activity", {}, 8_000)).stream_count ?? 0);

const spitzeStat = z.object({ stat_id: z.string(), rows: z.array(z.looseObject({ title: text, count: zahl, started: zahl })).default([]) });
/** Mit `stat_id` antwortet Tautulli mit einem Objekt, sonst mit einer Liste */
const spitzeSchema = z.union([z.array(spitzeStat), spitzeStat.transform((x) => [x])]);

/** Höchstzahl gleichzeitiger Streams in 30 Tagen (30 min); keine Personen, nur Anzahl und Beginn */
export const spitzeGleichzeitig = (tage = 30) =>
  cache.hole<{ anzahl: number; start: number } | null>(`tautulli:spitze:${tage}`, 30 * 60_000, async () =>
    liesSpitze(await tautulli("get_home_stats", { time_range: tage, stat_id: "most_concurrent" })),
  );

export function liesSpitze(roh: unknown): { anzahl: number; start: number } | null {
  const r = spitzeSchema.parse(roh).flatMap((x) => x.rows).find((x) => x.title === "Concurrent Streams");
  return r?.count ? { anzahl: r.count, start: r.started ?? 0 } : null;
}
