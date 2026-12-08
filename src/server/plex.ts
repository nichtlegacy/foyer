import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { cache, fehlerText } from "./cache";
import { config } from "./config";
import type { Bewertung } from "@/lib/typen";
import { bewertungenAus } from "./format";
import type { Roh } from "@/lib/sammlungen";
import type { Quelle } from "@/lib/typen";
import { abruf, leseJson, leseText, QuelleFehler, parallel } from "./http";
import { freigabenFrisch } from "./sitzung";
import { filterAusAttributen, KEIN_FILTER, type InhaltsFilter } from "@/lib/inhaltsfilter";

/**
 * Plex: lokaler Server (Admin-Token im Header) und plex.tv (Login, shared_servers).
 * Der Token steht nie in einer URL, nie in einer Fehlermeldung und nie in einem Log.
 */
export const PRODUCT = "Foyer";
const H = 3600_000;
/** Labels der Titel für den Inhaltsfilter: neue Labels (z. B. 4K nach dem Import) wirken nach spätestens 10 Minuten */
const FILTER_TTL = 10 * 60_000;

const plexUrl = (path: string, params: Record<string, string | number> = {}) => {
  const u = new URL(path, config().PLEX_URL);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  return u;
};

const adminHeaders = (): Record<string, string> => ({ Accept: "application/json", "X-Plex-Token": config().PLEX_TOKEN, "X-Plex-Product": PRODUCT });

async function plexGet(path: string, params: Record<string, string | number> = {}, timeoutMs = 10_000): Promise<unknown> {
  return leseJson("Plex", await abruf("Plex", plexUrl(path, params), { headers: adminHeaders() }, timeoutMs));
}

// --- Server ----------------------------------------------------------------

const identitySchema = z.object({ MediaContainer: z.object({ machineIdentifier: z.string() }) });

/** machineIdentifier des Plex-Servers: aus der Umgebung, sonst aus /identity (ohne Token), einmal je Prozess. */
export async function machineId(): Promise<string> {
  const fest = config().PLEX_MACHINE_ID;
  if (fest) return fest;
  const r = await cache.hole("plex:machine", 24 * H, async (signal) => {
    const res = await abruf("Plex", plexUrl("/identity"), { headers: { Accept: "application/json" }, signal });
    return identitySchema.parse(await leseJson("Plex", res)).MediaContainer.machineIdentifier;
  });
  if (!r.ok && !r.data) throw new QuelleFehler(fehlerText(r));
  return r.data as string;
}

export interface Sektion {
  id: number;
  name: string;
  typ: "movie" | "show" | "artist";
}

const sektionenSchema = z.object({
  MediaContainer: z.object({
    Directory: z.array(z.object({ key: z.coerce.number(), title: z.string(), type: z.string() })).default([]),
  }),
});

const holeSektionen = async () =>
  sektionenSchema
    .parse(await plexGet("/library/sections"))
    .MediaContainer.Directory.filter((d): d is typeof d & { type: Sektion["typ"] } => ["movie", "show", "artist"].includes(d.type))
    .map((d): Sektion => ({ id: d.key, name: d.title, typ: d.type }));

/** Bibliotheken des Servers (1 h) */
export const sektionen = () => cache.hole("plex:sektionen", H, holeSektionen);

/**
 * Bibliotheken des Servers für Entscheidungen, die nicht auf einem bis zu 1 h alten Stand beruhen dürfen (Live-Freigabe mit
 * Ausblendungen, Speichern der Bibliotheksliste): höchstens 30 s alt, sonst { ok: false } ohne Daten (fail closed). Ein frischer Stand
 * gilt danach auch für `sektionen`.
 */
export async function sektionenFrisch(): Promise<Quelle<Sektion[]>> {
  const q = await cache.hole("plex:sektionen:frisch", 30_000, holeSektionen, { streng: true });
  if (q.ok) cache.setze("plex:sektionen", q.data, Date.parse(q.stand));
  return q;
}

// --- Neu hinzugefügt ---------------------------------------------------------

const elternKey = z.union([z.string().regex(/^[1-9]\d*$/), z.int().positive()]).transform(String).optional().catch(undefined);

const itemSchema = z.looseObject({
  ratingKey: z.coerce.string(),
  type: z.string().optional(),
  title: z.string().optional(),
  year: z.number().optional(),
  duration: z.number().optional(),
  summary: z.string().optional(),
  addedAt: z.number().default(0),
  grandparentRatingKey: elternKey,
  grandparentTitle: z.string().optional(),
  parentRatingKey: elternKey,
  parentIndex: z.number().optional(),
  thumb: z.string().optional(),
  guid: z.string().optional(),
  grandparentGuid: z.string().optional(),
});
const listeSchema = z.object({ MediaContainer: z.object({ Metadata: z.array(itemSchema).default([]), totalSize: z.number().optional() }) });

export type Neu =
  | { typ: "movie"; ratingKey: string; titel: string; jahr: number | null; dauerMs: number | null; summary: string | null; addedAt: number; guid?: string }
  | { typ: "show"; ratingKey: string; titel: string; staffel: number | null; neu: number; addedAt: number; guid?: string };

const WOCHE = 7 * 86400;

/**
 * Neueste Titel einer Bibliothek: Filme direkt, bei Serien aus den neuesten Folgen gruppiert
 * (Staffel der neuesten Folge und wie viele Folgen davon in der Woche davor kamen).
 */
export function gruppiereNeu(items: z.infer<typeof itemSchema>[], typ: "movie" | "show"): Neu[] {
  const sortiert = [...items].sort((a, b) => b.addedAt - a.addedAt);
  if (typ === "movie") {
    return sortiert.map((m) => ({
      typ: "movie" as const,
      ratingKey: m.ratingKey,
      titel: m.title ?? "",
      jahr: m.year ?? null,
      dauerMs: m.duration ?? null,
      summary: m.summary?.trim() || null,
      addedAt: m.addedAt,
      guid: m.guid,
    }));
  }
  const out: Neu[] = [];
  const gesehen = new Set<string>();
  for (const e of sortiert) {
    const show = e.grandparentRatingKey;
    if (!show || gesehen.has(show)) continue;
    gesehen.add(show);
    const neu = sortiert.filter((x) => x.grandparentRatingKey === show && x.parentIndex === e.parentIndex && x.addedAt >= e.addedAt - WOCHE).length;
    out.push({ typ: "show", ratingKey: show, titel: e.grandparentTitle ?? "", staffel: e.parentIndex ?? null, neu, addedAt: e.addedAt, guid: e.grandparentGuid });
  }
  return out;
}

/**
 * Alles, was in den letzten `tage` Tagen in eine Bibliothek kam (Filme bzw. Serien aus ihren Folgen), neueste zuerst.
 * Je Bibliothek 5 min, für alle Nutzer gleich; die Auswahl nach Freigaben passiert später.
 */
export const neuInBibliothek = (lib: Sektion, tage: number) =>
  cache.hole(`plex:neu:${lib.id}:${tage}`, 5 * 60_000, async () => {
    const serie = lib.typ === "show";
    const seit = Math.floor(Date.now() / 1000) - tage * 86400;
    const r = listeSchema.parse(
      await plexGet(`/library/sections/${lib.id}/all`, { type: serie ? 4 : 1, sort: "addedAt:desc", "addedAt>>": seit, "X-Plex-Container-Start": 0, "X-Plex-Container-Size": serie ? 3000 : 200 }),
    );
    return gruppiereNeu(r.MediaContainer.Metadata, serie ? "show" : "movie");
  });

/**
 * Zuletzt hinzugefügte Titel einer Bibliothek (Filme, Serien, bei Musik Alben) mit Poster, neueste zuerst (1 h), höchstens `n`.
 * Für alle Nutzer gleich; die Freigabe und der Inhaltsfilter der Person greifen danach (daten.ts), der Bild-Proxy prüft bei jedem Bild.
 */
export const neuesteTitel = (lib: Sektion, n: number) =>
  cache.hole(`plex:neueste:${lib.id}:${n}`, H, async () => {
    const typ = { movie: 1, show: 2, artist: 9 }[lib.typ];
    const r = listeSchema.parse(await plexGet(`/library/sections/${lib.id}/all`, { type: typ, sort: "addedAt:desc", "X-Plex-Container-Start": 0, "X-Plex-Container-Size": n * 2 }));
    return r.MediaContainer.Metadata.filter((m) => typeof m.thumb === "string")
      .slice(0, n)
      .map((m) => ({
        ratingKey: m.ratingKey,
        titel: m.title ?? "",
        titelKey: lib.typ === "artist" ? (m.type === "album" ? m.parentRatingKey : undefined) : m.ratingKey,
      }));
  });

const guidSchema = z.object({ MediaContainer: z.object({ Metadata: z.array(z.object({ ratingKey: z.coerce.string(), guid: z.string().optional() })).default([]) }) });

/**
 * Plex-GUIDs aller Filme oder Serien einer Bibliothek (6 h), um über Bibliotheken hinweg ohne Doppelte zu zählen.
 * ponytail: lädt die ganze Liste (bei rund 5000 Filmen etwa 15 MB); bei deutlich größeren Bibliotheken seitenweise holen.
 */
export const guidsVon = (lib: Sektion) =>
  cache.hole(`plex:guids:${lib.id}`, 6 * H, async () =>
    guidSchema.parse(await plexGet(`/library/sections/${lib.id}/all`, { type: lib.typ === "show" ? 2 : 1 }, 60_000)).MediaContainer.Metadata.map((m) => m.guid ?? `rk:${m.ratingKey}`),
  );

// --- Labels (Inhaltsfilter) ------------------------------------------------------

const labelSchema = z.object({ MediaContainer: z.object({ Directory: z.array(z.object({ key: z.coerce.string(), title: z.string() })).default([]) }) });
const mitLabelSchema = z.object({
  MediaContainer: z.object({
    size: z.number().optional(),
    totalSize: z.number().optional(),
    Metadata: z.array(z.looseObject({ ratingKey: z.coerce.string(), Collection: z.array(z.looseObject({ tag: z.string() })).optional() })).default([]),
  }),
});

/** Label-IDs einer Bibliothek je Name (klein geschrieben; Plex unterscheidet Groß- und Kleinschreibung nicht) */
const labelIds = (lib: Sektion) =>
  cache.hole(`plex:labels:${lib.id}`, FILTER_TTL, async () => {
    const out: Record<string, string[]> = {};
    for (const d of labelSchema.parse(await plexGet(`/library/sections/${lib.id}/label`)).MediaContainer.Directory) (out[d.title.toLowerCase()] ??= []).push(d.key);
    return out;
  }, { streng: true });

/** ratingKey der Filme bzw. Serien mit dem Label → Sammlungen (Titel, klein geschrieben), in denen sie liegen */
export type MitLabel = Record<string, string[]>;

/**
 * Alle Titel einer Bibliothek, die ein Label tragen (10 min), für alle gleich. Eine Abfrage je Bibliothek und Label, nie je Titel.
 * Bei Serien zählt das Label der Serie (Staffeln und Folgen erben es). Ist die Liste unvollständig oder Plex nicht erreichbar,
 * kommt ein Fehler: der Aufrufer blendet dann alles aus (docs/security-design.md → Content filter).
 */
export const titelMitLabel = (lib: Sektion, label: string) =>
  cache.hole<MitLabel>(`plex:label:${lib.id}:${label}`, FILTER_TTL, async () => {
    const ids = await labelIds(lib);
    if (!ids.ok) throw new QuelleFehler(fehlerText(ids));
    const keys = ids.data[label];
    if (!keys) return {};
    const typ = { movie: 1, show: 2, artist: 8 }[lib.typ];
    const r = mitLabelSchema.parse(await plexGet(`/library/sections/${lib.id}/all`, { type: typ, label: keys.join(","), "X-Plex-Container-Start": 0, "X-Plex-Container-Size": 20000 }, 60_000)).MediaContainer;
    if ((r.totalSize ?? r.Metadata.length) > r.Metadata.length) throw new QuelleFehler("Plex: Liste der Titel mit Label unvollständig");
    return Object.fromEntries(r.Metadata.map((m) => [m.ratingKey, (m.Collection ?? []).map((c) => c.tag.toLowerCase())]));
  }, { timeoutMs: 70_000, streng: true });

// --- Einzelner Titel (Bild-Proxy, Zusammenfassung) ------------------------------

const sammlungsFelder = {
  smart: z.union([z.boolean(), z.number(), z.string()]).optional(),
  subtype: z.string().optional(),
  Label: z.array(z.unknown()).optional(),
};

/** Diese Einträge lassen sich nicht über die Collection-Tags der ausgeschlossenen Titel prüfen. */
const sammlungFilterUnsicher = (c: { smart?: boolean | number | string; subtype?: string; Label?: unknown[] }) =>
  (c.smart !== undefined && c.smart !== false && c.smart !== 0 && c.smart !== "0")
  || c.subtype === "episode" || !!c.Label?.length;

const metaSchema = z.object({
  MediaContainer: z.object({
    librarySectionID: z.coerce.number().optional(),
    Metadata: z.array(itemSchema.extend({ ...sammlungsFelder, childCount: z.coerce.number().optional(), librarySectionID: z.coerce.number().optional(), art: z.string().optional(), Rating: z.array(z.looseObject({ image: z.string().optional(), value: z.number().optional(), type: z.string().optional() })).optional() })).min(1),
  }),
});

export interface Meta {
  bibliothek: number;
  typ: string;
  /** ratingKey für Filter und Labels: Film, Serie oder Künstler (auch für deren untergeordnete Titel) */
  titelKey: string;
  sammlungFilterUnsicher?: boolean;
  /** Anzahl Einträge einer Sammlung (sonst null) */
  anzahl: number | null;
  titel: string;
  jahr: number | null;
  summary: string | null;
  /** Pfade mit Zeitstempel (Teil des Datei-Cache-Schlüssels) */
  thumb: string | null;
  art: string | null;
  bewertungen: Bewertung[];
}

/** Plex kennt die ID nicht */
export class UnbekannteId extends QuelleFehler {}

/**
 * Antwort von /library/metadata/<id> → Meta. Bei Sammlungen (Collections) steht die Bibliothek nur im Container
 * (librarySectionID), nicht im Eintrag; null, wenn keine Bibliothek erkennbar ist (z. B. Playlists).
 */
export function parseMeta(json: unknown): Meta | null {
  const m = metaSchema.parse(json).MediaContainer;
  const x = m.Metadata[0];
  const bibliothek = x.librarySectionID ?? m.librarySectionID;
  if (bibliothek === undefined) return null;
  const typ = x.type ?? "";
  const titelKey = typ === "episode" || typ === "track" ? (x.grandparentRatingKey ?? "")
    : typ === "season" || typ === "album" ? (x.parentRatingKey ?? "") : x.ratingKey;
  return { bibliothek, typ, titelKey, ...(typ === "collection" && { sammlungFilterUnsicher: sammlungFilterUnsicher(x) }), anzahl: typ === "collection" ? (x.childCount ?? null) : null, titel: x.title ?? "", jahr: x.year ?? null, summary: x.summary?.trim() || null, thumb: x.thumb ?? null, art: x.art ?? null, bewertungen: bewertungenAus(x.Rating, typ) };
}

/** Metadaten eines Titels oder einer Sammlung (1 h). Unbekannte IDs liefert Plex als 404; das kommt als UnbekannteId zurück. */
export async function meta(ratingKey: string, streng = false): Promise<Meta | null> {
  if (!/^\d{1,9}$/.test(ratingKey)) return null;
  const r = await cache.hole<Meta | null>(`plex:meta:${ratingKey}`, streng ? FILTER_TTL : H, async () => {
    const res = await abruf("Plex", plexUrl(`/library/metadata/${ratingKey}`, { includeLabels: 1 }), { headers: adminHeaders() });
    if (res.status === 404 || res.status === 400) {
      await res.body?.cancel();
      return null;
    }
    return parseMeta(await leseJson("Plex", res));
  }, { streng });
  if (!r.ok && r.data === undefined) throw new QuelleFehler(fehlerText(r));
  return r.data ?? null;
}

/**
 * Belegter Speicher einer Serien-Bibliothek in Byte, Summe über alle Folgen (24 h). Tautulli kennt das bei Serien nicht.
 * Seitenweise je 2000 Folgen (rund 5 MB je Seite), weil die ganze Liste über der JSON-Grenze läge.
 */
const SEITE = 2000;
type Folgen = { MediaContainer?: { totalSize?: number; Metadata?: { Media?: { Part?: { size?: number }[] }[] }[] } };
export const serienGroesse = (section: number) =>
  cache.hole<number>(`plex:serien-groesse:${section}`, 24 * H, async () => {
    let summe = 0;
    for (let start = 0, gesamt = 1; start < gesamt; start += SEITE) {
      const d = (await plexGet(`/library/sections/${section}/all`, { type: 4, "X-Plex-Container-Start": start, "X-Plex-Container-Size": SEITE }, 30_000)) as Folgen;
      const liste = d.MediaContainer?.Metadata ?? [];
      gesamt = d.MediaContainer?.totalSize ?? 0;
      for (const m of liste) for (const med of m.Media ?? []) for (const part of med.Part ?? []) summe += part.size ?? 0;
      if (!liste.length) break;
    }
    return summe;
  }, { timeoutMs: 120_000 });

/** Neu in `tage` Tagen je Bibliothek: Filme, bei Serien Folgen, bei Musik Titel (1 h) */
const neuZahlen = (tage: number) =>
  cache.hole(`plex:neu${tage}`, H, async () => {
    const s = await sektionen();
    if (!s.data) throw new QuelleFehler(fehlerText(s));
    const seit = Math.floor(Date.now() / 1000) - tage * 86400;
    const typNr = { movie: 1, show: 4, artist: 10 } as const;
    const zahlen = await parallel(s.data, 4, async (lib) => {
      const r = listeSchema.parse(await plexGet(`/library/sections/${lib.id}/all`, { type: typNr[lib.typ], "addedAt>>": seit, "X-Plex-Container-Start": 0, "X-Plex-Container-Size": 0 }));
      return [lib.id, r.MediaContainer.totalSize ?? 0] as const;
    });
    return Object.fromEntries(zahlen) as Record<number, number>;
  });

// --- Sammlungen ----------------------------------------------------------------

const sammlungenSchema = z.object({
  MediaContainer: z.object({
    Metadata: z.array(z.looseObject({ ...sammlungsFelder, ratingKey: z.coerce.string(), title: z.string(), titleSort: z.string().optional(), childCount: z.coerce.number().default(0) })).default([]),
  }),
});

/** Sammlungen einer Bibliothek (1 h), für alle Nutzer gleich; die Auswahl nach Freigaben trifft daten.ts */
export const sammlungenVon = (lib: Sektion, streng = false) =>
  cache.hole(`plex:sammlungen:${lib.id}`, streng ? FILTER_TTL : H, async () =>
    sammlungenSchema
      .parse(await plexGet(`/library/sections/${lib.id}/collections`, { includeLabels: 1 }, 20_000))
      .MediaContainer.Metadata
      .map(
        (c): Roh & { filterUnsicher: boolean } => ({
          ratingKey: c.ratingKey,
          titel: c.title,
          sortTitel: c.titleSort ?? "",
          anzahl: c.childCount,
          typ: c.subtype === "show" || c.subtype === "episode" ? c.subtype : "movie",
          bibliothek: lib.name,
          filterUnsicher: sammlungFilterUnsicher(c),
        }),
      ), { streng },
  );

export const neu7 = () => neuZahlen(7);
export const neu30 = () => neuZahlen(30);

// --- plex.tv: Freigaben ----------------------------------------------------------

export interface Freigaben {
  /** Plex-ID des Owners */
  adminId: number;
  /** Plex-ID → Bibliotheks-IDs; null: alle Bibliotheken */
  nutzer: Record<number, number[] | null>;
  /** Plex-ID → Inhaltsfilter der Freigabe (nur Personen mit Filter); wie die Bibliotheken nie im Cookie */
  filter: Record<number, InhaltsFilter>;
}

const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

// Selbstschließendes <SharedServer …/> (Freigabe ohne Bibliotheken) darf nicht bis zum nächsten </SharedServer> reichen,
// sonst bekäme diese Person die Bibliotheken der nächsten. Attributwerte dürfen ein `>` enthalten.
const SHARED_SERVER = /<SharedServer\b((?:"[^"]*"|[^>"])*?)(?:\/>|>([\s\S]*?)<\/SharedServer>)/g;

/**
 * shared_servers (XML) → Plex-ID → freigegebene Bibliotheken. Liest nur userID, allLibraries und die Sections;
 * accessToken, Mail und Namen aus der Antwort werden nie angefasst.
 */
export function parseSharedServers(xml: string): Freigaben["nutzer"] {
  const out: Freigaben["nutzer"] = {};
  for (const m of xml.matchAll(SHARED_SERVER)) {
    const uid = Number(attr(m[1], "userID"));
    if (!Number.isInteger(uid) || uid <= 0) continue;
    if (attr(m[1], "allLibraries") === "1") {
      out[uid] = null;
      continue;
    }
    const libs: number[] = [];
    for (const s of (m[2] ?? "").matchAll(/<Section\b([^>]*?)\/?>/g)) {
      const key = Number(attr(s[1], "key"));
      if (attr(s[1], "shared") === "1" && Number.isInteger(key)) libs.push(key);
    }
    out[uid] = libs;
  }
  return out;
}

/**
 * shared_servers → Plex-ID → Inhaltsfilter. Liest nur userID und die Attribute `filter…` (Werte wie `label!=4K`);
 * Personen ohne Filter fehlen in der Antwort.
 */
export function parseInhaltsfilter(xml: string): Freigaben["filter"] {
  const out: Freigaben["filter"] = {};
  for (const m of xml.matchAll(SHARED_SERVER)) {
    const uid = Number(attr(m[1], "userID"));
    if (!Number.isInteger(uid) || uid <= 0) continue;
    const filter = Object.fromEntries([...m[1].matchAll(/\b(filter\w*)="([^"]*)"/gi)].map((a) => [a[1], a[2]]));
    const f = filterAusAttributen(filter);
    if (JSON.stringify(f) !== JSON.stringify(KEIN_FILTER)) out[uid] = f;
  }
  return out;
}

const userSchema = z.looseObject({ id: z.number(), username: z.string().optional(), title: z.string().optional() });

const plexTv = () => config().PLEX_TV_URL.replace(/\/$/, "");

const tvHeaders = (token: string): Record<string, string> => ({ Accept: "application/json", "X-Plex-Token": token, "X-Plex-Product": PRODUCT, "X-Plex-Client-Identifier": clientId() });

const FREIGABEN = "plex:freigaben";

async function holeFreigaben(): Promise<Freigaben> {
  const id = await machineId();
  const [xml, owner] = await Promise.all([
    abruf("plex.tv", `${plexTv()}/api/servers/${id}/shared_servers`, { headers: { "X-Plex-Token": config().PLEX_TOKEN, "X-Plex-Product": PRODUCT } }).then((r) => leseText("plex.tv", r)),
    abruf("plex.tv", `${plexTv()}/api/v2/user`, { headers: tvHeaders(config().PLEX_TOKEN) }).then((r) => leseJson("plex.tv", r)),
  ]);
  return { adminId: userSchema.parse(owner).id, nutzer: parseSharedServers(xml), filter: parseInhaltsfilter(xml) };
}

/** shared_servers und Owner-ID (1 h). Bei Ausfall begrenzt die Sitzungsprüfung das Alter des letzten Stands. */
export const freigaben = () => cache.hole<Freigaben>(FREIGABEN, H, holeFreigaben);

/** Wie `freigaben`, aber nie ein abgelaufener Stand: nach Ablauf wird neu geholt, scheitert das, kommt { ok: false } ohne Daten (Owner-Nachweis für Schreibaktionen). */
export const freigabenStreng = () => cache.hole<Freigaben>(FREIGABEN, H, holeFreigaben, { streng: true });

/** Bibliotheken einer Person laut Freigaben; null: nicht (mehr) berechtigt */
export function zuordnung(f: Freigaben, plexId: number, alle: number[]): { libs: number[]; admin: boolean } | null {
  if (f.adminId === plexId) return { libs: alle, admin: true };
  const libs = f.nutzer[plexId];
  if (libs === undefined) return null;
  return { libs: libs === null ? alle : libs, admin: false };
}

const alleSektionen = async () => (await sektionen()).data?.map((s) => s.id) ?? [];

/** Bibliotheken und Inhaltsfilter einer Person laut Freigaben (Zwischenspeicher); null: nicht (mehr) berechtigt oder kein Stand. Der Admin hat nie einen Filter. */
export async function bibliothekenVon(plexId: number): Promise<{ libs: number[]; admin: boolean; filter: InhaltsFilter } | null> {
  const f = await freigaben();
  const z = f.data ? zuordnung(f.data, plexId, await alleSektionen()) : null;
  return z && { ...z, filter: z.admin ? KEIN_FILTER : (f.data!.filter[plexId] ?? KEIN_FILTER) };
}

// --- plex.tv: Anmeldung -----------------------------------------------------------

/** Stabile Client-ID dieser Installation, aus dem Geheimnis abgeleitet. Nicht geheim: der Browser legt die PIN damit selbst an. */
export const clientId = () => `foyer-${createHash("sha256").update(`${config().FOYER_SESSION_SECRET}:plex-client`).digest("hex").slice(0, 24)}`;

const pinSchema = z.looseObject({ id: z.number(), code: z.string(), authToken: z.string().nullable().optional() });

/** Token der PIN, solange noch niemand bestätigt hat: null. Abgelaufene oder unbekannte PIN: "abgelaufen". */
export async function pinAbfragen(id: number, code: string): Promise<string | null | "abgelaufen"> {
  const res = await abruf("plex.tv", `${plexTv()}/api/v2/pins/${id}?code=${encodeURIComponent(code)}`, { headers: { Accept: "application/json", "X-Plex-Client-Identifier": clientId() } });
  if (res.status === 404 || res.status === 410) {
    await res.body?.cancel();
    return "abgelaufen";
  }
  return pinSchema.parse(await leseJson("plex.tv", res)).authToken ?? null;
}

const ressourcenSchema = z.array(z.looseObject({ clientIdentifier: z.string().optional(), provides: z.string().optional() }));

/**
 * Der Plex-Token der Person wird hier genau einmal benutzt (Identität, Ressourcen) und nicht aufbewahrt.
 * Berechtigt ist, wer den Plex-Server in seinen Ressourcen hat; die Bibliotheken kommen über den Admin-Token.
 */
export async function anmelden(token: string): Promise<{ plexId: number; name: string; libs: number[] } | "kein-zugang"> {
  const id = await machineId();
  const [user, ressourcen] = await Promise.all([
    abruf("plex.tv", `${plexTv()}/api/v2/user`, { headers: tvHeaders(token) }).then((r) => leseJson("plex.tv", r)),
    abruf("plex.tv", `${plexTv()}/api/v2/resources?includeHttps=1&includeRelay=0`, { headers: tvHeaders(token) }).then((r) => leseJson("plex.tv", r)),
  ]);
  const u = userSchema.parse(user);
  if (!ressourcenSchema.parse(ressourcen).some((r) => r.clientIdentifier === id && (r.provides ?? "server").includes("server"))) return "kein-zugang";
  // Frisch von plex.tv statt aus dem Zwischenspeicher: ein neu Eingeladener soll nicht eine Stunde warten.
  // Der Zwischenspeicher wird nur bei Erfolg ersetzt; schlägt der Abruf fehl, gilt der letzte Stand, solange er frisch genug ist
  // (sonst Fehler statt „kein Zugang“). Ein Aussetzer von plex.tv beim Login meldet so niemand anderen ab.
  let f: Freigaben;
  try {
    f = await holeFreigaben();
    cache.setze(FREIGABEN, f);
  } catch {
    const alt = await freigaben();
    if (!alt.data || !freigabenFrisch(alt.stand, Date.now())) throw new QuelleFehler("plex.tv nicht erreichbar");
    f = alt.data;
  }
  const b = zuordnung(f, u.id, await alleSektionen());
  if (!b) return "kein-zugang";
  return { plexId: u.id, name: u.title || u.username || `Plex ${u.id}`, libs: b.libs };
}
