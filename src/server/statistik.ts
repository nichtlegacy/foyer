import type { ArtId } from "@/components/arten";
import type { Sprache, Texte } from "@/i18n";
import type { Anteil, DuStatistik, Marathon, Marke, PosterTitel, Vergleich, VerlaufPunkt, ZahlTeil, Zeitpunkt } from "@/lib/typen";
import { marke } from "./geraete";
import type { AbspielungMehr, EigeneTops, RangZeile, Schau, Tagesreihe } from "./tautulli";

/**
 * Aggregation der Statistik „Du“: rein und ohne Netz, damit sie sich testen lässt. Die Rohdaten kommen aus
 * `tautulli.ts` (Live) oder `fixtures/statistik.json`; beide laufen durch dieselben Funktionen.
 */

/** Zeitzone der Instanz (FOYER_TIMEZONE): Tagesgrenzen, Wochentag und Stunde richten sich danach, nicht nach der Sprache */
/** Nur Filme und Serien zählen (Musik ist ausgeblendet, Live-TV gibt es nicht) */
const ZAEHLT = new Set(["TV", "Movies"]);

const formate = new Map<string, Intl.DateTimeFormat>();
const fmt = (zone: string) => {
  let f = formate.get(zone);
  if (!f) formate.set(zone, (f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" })));
  return f;
};
const WOCHENTAG: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Datum, Wochentag (0 = Montag) und Stunde einer Unix-Zeit in der Zeitzone `zone` */
export function ortszeit(sekunden: number, zone: string) {
  const p = Object.fromEntries(fmt(zone).formatToParts(new Date(sekunden * 1000)).map((x) => [x.type, x.value]));
  return { datum: `${p.year}-${p.month}-${p.day}`, tag: WOCHENTAG[p.weekday], stunde: Number(p.hour) };
}

const summe = (z: number[]) => z.reduce((a, b) => a + b, 0);

/** Je Tag die Summe aller zählenden Reihen (Filme und Serien), oder nur einer */
export const proTag = (t: Tagesreihe, nur?: "TV" | "Movies"): number[] =>
  t.categories.map((_, i) => summe(t.series.filter((s) => (nur ? s.name === nur : ZAEHLT.has(s.name))).map((s) => s.data[i] ?? 0)));

/** Summe der letzten `n` Werte und der `n` davor. Fehlt der Vorzeitraum (zu wenig Daten), steht dort 0. */
export const vergleiche = (werte: number[], n: number): Vergleich => ({ jetzt: summe(werte.slice(-n)), vorher: summe(werte.slice(-2 * n, -n)) });

const tageImMonat = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).getUTCDate();

/**
 * Verlauf der letzten `n` Tage: bei 30 je Tag, sonst je Kalendermonat. Die Monate an den Rändern sind Teilmonate
 * (der Zeitraum beginnt mitten im Monat und endet heute), damit die Summe zu den Kopfzahlen passt.
 */
export function verlauf(tage: string[], plays: number[], sekunden: number[], n: number, folgen: number[] = [], filme: number[] = []): VerlaufPunkt[] {
  const von = Math.max(0, tage.length - n);
  const t = tage.slice(von);
  const punkt = (d: string, i: number): VerlaufPunkt => ({ von: d, plays: plays[von + i] ?? 0, folgen: folgen[von + i] ?? 0, filme: filme[von + i] ?? 0, sekunden: sekunden[von + i] ?? 0 });
  if (n <= 31) return t.map(punkt);
  const monate = new Map<string, VerlaufPunkt>();
  t.forEach((d, i) => {
    const m = monate.get(d.slice(0, 7));
    if (!m) return void monate.set(d.slice(0, 7), punkt(d, i));
    const x = punkt(d, i);
    m.plays += x.plays;
    m.folgen += x.folgen;
    m.filme += x.filme;
    m.sekunden += x.sekunden;
    monate.set(d.slice(0, 7), m);
  });
  const liste = [...monate.values()];
  if (liste.length && !liste[0].von.endsWith("-01")) liste[0].teil = "anfang";
  const heute = t.at(-1);
  const letzter = liste.at(-1);
  if (heute && letzter && Number(heute.slice(8)) < tageImMonat(heute)) letzter.teil = letzter.teil ? letzter.teil : "ende";
  return liste;
}

/** [Wochentag Mo bis So][Stunde 0 bis 23] */
export function heatmap(schau: Pick<Schau, "start">[], zone: string): number[][] {
  const h = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const s of schau) {
    const o = ortszeit(s.start, zone);
    h[o.tag][o.stunde]++;
  }
  return h;
}

/** Mindestens so viele Wiedergaben, damit ein Satz zur Heatmap etwas aussagt */
export const MIN_HEATMAP = 10;

/** Der Wochentag mit den meisten Wiedergaben (0 = Montag) und dessen stärkste Stunde; zu wenig Daten: null */
export function hauptzeit(h: number[][]): Zeitpunkt | null {
  const tage = h.map(summe);
  if (summe(tage) < MIN_HEATMAP) return null;
  const tag = tage.indexOf(Math.max(...tage));
  return { tag, stunde: h[tag].indexOf(Math.max(...h[tag])) };
}

/** „Meist sonntags gegen 20 Uhr“ */
export function heatmapSatz(h: number[][], t: Texte): string | null {
  const z = hauptzeit(h);
  return z && t.statistik.heatmap.satz(t.kennzahlen.tagLang[z.tag], z.stunde);
}

type Abruf = Pick<AbspielungMehr, "userId" | "start" | "dauer" | "typ" | "entscheidung">;

/** Startseite: Stunden, Anteil Original (nicht umgewandelt) und Hauptzeit, nur Filme und Folgen; einmal für alle, einmal für eine Person */
export function serverZahlen(plays: Abruf[], plexId: number, zone: string): { alle: ZahlTeil; du: ZahlTeil } {
  const sichtbar = plays.filter((p) => p.typ === "movie" || p.typ === "episode");
  const teil = (l: Abruf[]): ZahlTeil => ({
    stunden: summe(l.map((p) => p.dauer ?? 0)) / 3600,
    original: l.length ? l.filter((p) => p.entscheidung !== "transcode").length / l.length : null,
    zeit: hauptzeit(heatmap(l, zone)),
  });
  return { alle: teil(sichtbar), du: teil(sichtbar.filter((p) => p.userId === plexId)) };
}

const sichtbar = (s: Schau) => s.art === "movie" || s.art === "episode";

interface Tag {
  sek: number;
  titel: Set<number | string>;
  haupt: Map<string, number>;
}

/** Der Tag mit der meisten Schauzeit, mit der Serie oder dem Film, der ihn dominiert */
export function marathon(schau: Schau[], zone: string): Marathon | null {
  const tage = new Map<string, Tag>();
  for (const s of schau.filter(sichtbar)) {
    const d = ortszeit(s.start, zone).datum;
    const t = tage.get(d) ?? { sek: 0, titel: new Set(), haupt: new Map() };
    t.sek += s.sekunden;
    t.titel.add(s.ratingKey ?? s.titel);
    const name = (s.art === "episode" ? s.serie : s.titel) || s.titel;
    t.haupt.set(name, (t.haupt.get(name) ?? 0) + s.sekunden);
    tage.set(d, t);
  }
  let best: [string, Tag] | null = null;
  for (const e of tage) if (!best || e[1].sek > best[1].sek) best = e;
  if (!best || best[1].sek <= 0) return null;
  const [datum, t] = best;
  const haupt = [...t.haupt].sort((a, b) => b[1] - a[1])[0][0];
  return { datum, sekunden: t.sek, titel: t.titel.size, haupt };
}

/** Serie, von der die meisten verschiedenen Folgen liefen (mindestens zwei) */
export function meisteFolgen(schau: Schau[]): { serie: string; serieKey: number; folgen: number } | null {
  const serien = new Map<number, { serie: string; serieKey: number; folgen: Set<number> }>();
  for (const s of schau) {
    if (s.art !== "episode" || s.serieKey === null || s.ratingKey === null) continue;
    const e = serien.get(s.serieKey) ?? { serie: s.serie, serieKey: s.serieKey, folgen: new Set<number>() };
    e.folgen.add(s.ratingKey);
    serien.set(s.serieKey, e);
  }
  const top = [...serien.values()].sort((a, b) => b.folgen.size - a.folgen.size)[0];
  return top && top.folgen.size >= 2 ? { serie: top.serie, serieKey: top.serieKey, folgen: top.folgen.size } : null;
}

/** Filme, Serien und Anime (Bibliotheken `anime`) nach Wiedergaben; `libs` sind nur Bibliotheken, die die Person sieht und die nicht ausgeblendet sind */
export function arten(tops: EigeneTops, libs: number[], anime: readonly number[], t: Texte): Anteil[] {
  const je = new Map<ArtId, number>();
  for (const b of tops.bibliotheken) {
    if (!libs.includes(b.id)) continue;
    const art: ArtId | null = anime.includes(b.id) ? "anime" : b.art === "movie" ? "filme" : b.art === "show" ? "serien" : null;
    if (art) je.set(art, (je.get(art) ?? 0) + b.plays);
  }
  return [...je].map(([art, plays]) => ({ name: t.gemein[art], art, plays })).filter((a) => a.plays > 0).sort((a, b) => b.plays - a.plays);
}

/** Höchstens so viele Geräte einzeln, der Rest als „Weitere“ */
export const MAX_GERAETE = 5;

/** Geräte nach Wiedergaben. top_platforms kennt nur die Plattform, deshalb gibt es „Android“ statt Android-TV. */
export function geraete(tops: EigeneTops, t: Texte): Anteil[] {
  const je = new Map<Marke, number>();
  for (const p of tops.plattformen) {
    const m = marke("", p.plattform);
    je.set(m, (je.get(m) ?? 0) + p.plays);
  }
  const alle = [...je].filter(([, plays]) => plays > 0).sort((a, b) => b[1] - a[1]);
  const kopf = alle.slice(0, MAX_GERAETE).map(([m, plays]): Anteil => ({ name: t.marken[m], plays, marke: m }));
  const rest = summe(alle.slice(MAX_GERAETE).map((a) => a[1]));
  return rest ? [...kopf, { name: t.statistik.weitere, plays: rest, marke: "unbekannt" }] : kopf;
}

/** Original: Direct Play und Direct Stream (die Datei bleibt unverändert), umgewandelt: Transcode */
export function qualitaet(t: Tagesreihe, n: number): DuStatistik["qualitaet"] {
  const von = Math.max(0, t.categories.length - n);
  const s = (name: string) => summe(t.series.find((x) => x.name === name)?.data.slice(von).map((v) => v ?? 0) ?? []);
  return { original: s("Direct Play") + s("Direct Stream"), umgewandelt: s("Transcode"), direkt: s("Direct Play"), kopie: s("Direct Stream") };
}

const STUFEN = ["4K", "1080p", "720p", "SD"] as const;
/** Auflösung der Datei (get_plays_by_source_resolution): Kategorien sind Auflösungen, die Reihen Direct Play, Direct Stream, Transcode. 576p, 480p und SD zählen als SD. Die meisten zuerst. */
export function aufloesung(t: Tagesreihe | null): Anteil[] {
  if (!t) return [];
  const je = new Map<string, number>();
  t.categories.forEach((c, i) => {
    const name = /4k|2160/i.test(c) ? "4K" : c === "1080p" || c === "720p" ? c : "SD";
    je.set(name, (je.get(name) ?? 0) + summe(t.series.map((x) => x.data[i] ?? 0)));
  });
  // die meisten zuerst (der Aufteilungsbalken färbt den ersten gelb), bei Gleichstand von 4K nach SD
  return STUFEN.map((name) => ({ name, plays: je.get(name) ?? 0 })).filter((a) => a.plays > 0).sort((a, b) => b.plays - a.plays);
}

/** Je Gerät (Marke aus der Plattform): wie oft umgewandelt wurde; nur Geräte mit Umwandlung, die meisten zuerst */
export function umgewandeltAuf(schau: Schau[], t: Texte, max = 3): DuStatistik["umgewandeltAuf"] {
  const je = new Map<Marke, { plays: number; umgewandelt: number }>();
  for (const s of schau) {
    if (!s.entscheidung || !s.plattform) continue;
    const m = marke("", s.plattform);
    const e = je.get(m) ?? { plays: 0, umgewandelt: 0 };
    e.plays++;
    if (s.entscheidung === "transcode") e.umgewandelt++;
    je.set(m, e);
  }
  return [...je]
    .filter(([, e]) => e.umgewandelt > 0)
    .sort((a, b) => b[1].umgewandelt - a[1].umgewandelt || a[1].plays - b[1].plays)
    .slice(0, max)
    .map(([m, e]) => ({ name: t.marken[m], marke: m, ...e }));
}

/** Poster für Top-Titel: nur aus `libs` (sichtbar, nicht ausgeblendet), ohne Doppelte (derselbe Titel in zwei Bibliotheken) */
export function posterTitel(zeilen: RangZeile[], libs: number[], poster: (rk: number) => string, href: (rk: number) => string, limit: number): PosterTitel[] {
  const gesehen = new Set<string>();
  return zeilen
    .filter((z) => z.ratingKey !== null && z.bibliothek !== null && libs.includes(z.bibliothek) && z.titel)
    .filter((z) => !gesehen.has(z.titel) && !!gesehen.add(z.titel))
    .slice(0, limit)
    .map((z) => ({ titel: z.titel, plays: z.plays, sekunden: z.sekunden ?? 0, poster: poster(z.ratingKey!), href: href(z.ratingKey!) }));
}

/** Titel je Posterreihe */
export const MAX_POSTER = 6;

export interface DuRoh {
  /** Sprache und Zeitzone der Instanz */
  sprache: Sprache;
  tage: 30 | 365;
  /** Unix-Sekunden: Bezugspunkt für „letzte n Tage“ (Fixtures: Stand der Aufnahme) */
  jetzt: number;
  /** Wiedergaben und Sekunden je Tag über 2 × tage Tage (Tagesreihe get_plays_by_date) */
  plays: Tagesreihe;
  dauer: Tagesreihe;
  stream: Tagesreihe;
  tops: EigeneTops;
  schau: Schau[];
  /** Darf der Titel dieser Wiedergabe als Text erscheinen (Inhaltsfilter)? Heatmap und Zahlen zählen alles, Titel nur die sichtbaren. */
  titelSichtbar?: (s: Schau) => boolean;
  /** Bibliotheken der Person ohne ausgeblendete */
  libs: number[];
  /** Davon die Anime-Bibliotheken (Merkmal `anime`), eigene Art in „Was du schaust“ */
  anime?: number[];
  poster: (rk: number) => string;
  href: (rk: number) => string;
  /** Wiedergaben nach Auflösung der Datei (fehlt in alten Aufnahmen) */
  aufl?: Tagesreihe | null;
  /** Nur Server: Spitze gleichzeitiger Streams */
  spitze?: { anzahl: number; start: number } | null;
}

export function baueDu(r: DuRoh): DuStatistik {
  const { t, zeitzone: zone } = r.sprache;
  const n = r.tage;
  const plays = proTag(r.plays);
  const sek = proTag(r.dauer);
  const ab = r.jetzt - n * 86400;
  const schau = r.schau.filter((s) => s.start >= ab);
  const h = heatmap(schau.filter(sichtbar), zone);
  const mitTitel = r.titelSichtbar ? schau.filter(r.titelSichtbar) : schau;
  const std = vergleiche(sek, n);
  const mf = meisteFolgen(mitTitel);
  return {
    tage: n,
    stunden: { jetzt: std.jetzt / 3600, vorher: std.vorher / 3600 },
    plays: vergleiche(plays, n),
    verlauf: verlauf(r.plays.categories, plays, sek, n, proTag(r.plays, "TV"), proTag(r.plays, "Movies")),
    heatmap: h,
    heatmapSatz: heatmapSatz(h, t),
    serien: posterTitel(r.tops.serien, r.libs, r.poster, r.href, MAX_POSTER),
    filme: posterTitel(r.tops.filme, r.libs, r.poster, r.href, MAX_POSTER),
    arten: arten(r.tops, r.libs, r.anime ?? [], t),
    geraete: geraete(r.tops, t),
    qualitaet: qualitaet(r.stream, n),
    umgewandeltAuf: umgewandeltAuf(schau.filter(sichtbar), t),
    aufloesung: aufloesung(r.aufl ?? null),
    spitze: r.spitze ?? null,
    marathon: marathon(mitTitel, zone),
    meisteFolgen: mf && { serie: mf.serie, folgen: mf.folgen, poster: r.poster(mf.serieKey), href: r.href(mf.serieKey) },
  };
}
