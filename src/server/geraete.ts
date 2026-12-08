import type { Texte } from "@/i18n";
import type { Entscheidung, GeraetNutzung, Marke } from "@/lib/typen";
import type { StreamDaten, Wiedergabe } from "./tautulli";

/** Aggregation „Deine Geräte“: rein und ohne Netz, damit sie sich testen lässt. */

const CODEC: Record<string, string> = {
  h264: "H.264", avc: "H.264", hevc: "HEVC", h265: "HEVC", av1: "AV1", vp9: "VP9", mpeg2video: "MPEG-2", mpeg4: "MPEG-4", vc1: "VC-1",
  eac3: "Dolby Digital Plus", ac3: "Dolby Digital", dca: "DTS", dts: "DTS", "dts-hd": "DTS-HD", truehd: "Dolby TrueHD",
  aac: "AAC", flac: "FLAC", mp3: "MP3", opus: "Opus", vorbis: "Vorbis", pcm: "PCM",
};
const KANAELE: Record<number, string> = { 1: "Mono", 2: "Stereo", 6: "5.1", 7: "6.1", 8: "7.1" };

export const codecName = (c: string) => (c ? (CODEC[c.toLowerCase()] ?? c.toUpperCase()) : "");
export const kanalName = (n: number | null, t: Texte) => (n ? (KANAELE[n] ?? t.admin.kanaele(n)) : "");
const aufloesung = (r: string) => (r.toLowerCase() === "4k" ? "4K" : r.toLowerCase() === "sd" ? "SD" : r);
const zusammen = (t: Texte, ...teile: string[]) => teile.filter(Boolean).join(" ") || t.admin.nichtErfasst;

/** "direct play" und "copy" lassen die Datei unverändert */
export const original = (entscheidung: string) => entscheidung !== "transcode";

/** Markenfläche aus Produkt, Plattform und Gerätename */
export function marke(produkt: string, plattform: string, player = ""): Marke {
  const p = produkt.toLowerCase();
  const pl = plattform.toLowerCase();
  if (p.includes("infuse")) return "infuse";
  if (p.includes("plezy")) return "plezy";
  if (p.includes("firetv") || p.includes("fire tv") || /^aft/i.test(player)) return "firetv";
  if (p.includes("android (tv)") || p.includes("android tv")) return "androidtv";
  if (p.includes("android") || pl === "android") return "android";
  if (p.includes("apple tv") || pl === "tvos") return "appletv";
  if (p.includes("ios") || pl === "ios") return "ios";
  if (p.includes("mac") || pl === "macos") return "mac";
  if (p.includes("windows") || pl === "windows") return "windows";
  if (p.includes("samsung") || pl === "tizen") return "samsung";
  if (p.includes("lg") || pl === "webos") return "lg";
  if (p.includes("playstation") || pl === "playstation") return "playstation";
  if (pl.includes("edge")) return "edge";
  if (pl.includes("chrome")) return "chrome";
  if (pl.includes("firefox")) return "firefox";
  if (pl.includes("safari")) return "safari";
  return "unbekannt";
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "geraet";

/** Wie viele Wiedergaben je Gerät als Folge gezeigt werden */
export const MAX_SEQ = 30;
const MAX_BEISPIEL_TITEL = 10;

function entscheidung(s: StreamDaten): Entscheidung {
  if (!original(s.videoEntscheidung)) return "v";
  return original(s.tonEntscheidung) ? "o" : "a";
}

/**
 * Wiedergaben (neueste zuerst) nach Gerät und App gruppieren. `streams` enthält die Stream-Daten je row_id;
 * fehlt eine Wiedergabe dort (nicht ausgewertet oder ohne Daten), zählt sie nur in `plays`.
 * `sichtbar`: Titel, die Plex der Person wegen ihres Inhaltsfilters verbirgt, zählen mit, erscheinen aber nie als Text (der Signalweg
 * nimmt trotzdem die neueste Wiedergabe, nur ohne Titel: Codec und Auflösung verraten nichts).
 */
export function aggregiere(plays: Wiedergabe[], streams: Map<number, StreamDaten | null>, t: Texte, sichtbar: (w: Wiedergabe) => boolean = () => true): GeraetNutzung[] {
  const gruppen = new Map<string, { name: string; app: string; marke: Marke; plays: number; analysiert: number; seq: Entscheidung[]; bild: number; ton: number; beispiel?: GeraetNutzung["beispiel"]; umgewandelt: Set<string> }>();
  for (const w of plays) {
    const name = w.player || w.plattform || t.admin.unbekanntesGeraet;
    const id = slug(`${name}-${w.produkt}`);
    let g = gruppen.get(id);
    if (!g) {
      g = { name, app: w.produkt.replace(/^Plex for (.*)$/, (_, rest: string) => t.admin.plexApp(rest)), marke: marke(w.produkt, w.plattform, w.player), plays: 0, analysiert: 0, seq: [], bild: 0, ton: 0, umgewandelt: new Set() };
      gruppen.set(id, g);
    }
    g.plays++;
    const s = streams.get(w.rowId);
    if (!s) continue;
    g.analysiert++;
    if (g.seq.length < MAX_SEQ) g.seq.push(entscheidung(s));
    if (original(s.videoEntscheidung)) g.bild++;
    else if (g.umgewandelt.size < MAX_BEISPIEL_TITEL && w.titel && sichtbar(w)) g.umgewandelt.add(w.titel);
    if (original(s.tonEntscheidung)) g.ton++;
    // Signalweg: die neueste sichtbare Wiedergabe; sind alle verborgen, die neueste ohne Titel (Codecs verraten nichts)
    if (!g.beispiel || (!g.beispiel.titel && sichtbar(w))) {
      const bsp: NonNullable<GeraetNutzung["beispiel"]> = {
        titel: sichtbar(w) ? w.vollerTitel : "",
        bild: [
          zusammen(t, codecName(s.videoCodec), aufloesung(s.videoAufloesung)),
          zusammen(t, codecName(s.streamVideoCodec || s.videoCodec), aufloesung(s.streamVideoAufloesung || s.videoAufloesung)),
          original(s.videoEntscheidung),
        ],
        ton: [
          zusammen(t, codecName(s.tonCodec), kanalName(s.tonKanaele, t)),
          zusammen(t, codecName(s.streamTonCodec || s.tonCodec), kanalName(s.streamTonKanaele ?? s.tonKanaele, t)),
          original(s.tonEntscheidung),
        ],
      };
      if (!g.beispiel || bsp.titel) g.beispiel = bsp;
    }
  }
  return [...gruppen.entries()]
    .map(([id, g]): GeraetNutzung => ({
      id,
      name: g.name,
      app: g.app,
      marke: g.marke,
      plays: g.plays,
      analysiert: g.analysiert,
      seq: g.seq,
      bildOriginal: g.bild,
      tonOriginal: g.ton,
      beispiel: g.beispiel ?? null,
      bildUmgewandeltBei: [...g.umgewandelt],
    }))
    .sort((a, b) => b.plays - a.plays);
}
