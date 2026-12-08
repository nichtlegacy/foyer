import "server-only";
import { z } from "zod";
import type { BibliothekInfo } from "@/lib/bibliotheken";
import { bibliothekenInfo, sichtbare } from "./bibliotheken";
import type { Sprache, Texte } from "@/i18n";
import { plattformName, sichererName } from "@/lib/admin";
import { alleStreamsAn } from "@/lib/live";
import type { Marke } from "@/lib/typen";
import { codecName, kanalName, marke } from "./geraete";
import type { Bibliothek, Quelle, Status } from "@/lib/typen";
import { cache, fehlerText } from "./cache";
import { fixtureMode } from "./config";
import * as daten from "./daten";
import { parallel } from "./http";
import { instanz } from "./instanz";
import { liveFreigabe } from "./live-freigabe";
import { freigaben, neu30, serienGroesse } from "./plex";
import { getSession, type Session } from "./session";
import { sichtbareTitel } from "./sichtbarkeit";
import { sprache } from "./sprache";
import { tautulli } from "./tautulli";
import admin from "./fixtures/admin.json";
import fx from "./fixtures/server.json";

/**
 * Verwaltung (/admin), Bereich Server und Bibliotheken: nur lesend, Aufruf nur nach `verlangeAdmin()`.
 * Quellen: Plex (Bibliotheken, neu in 7/30 Tagen), plex.tv (Freigaben → Zugriff je Bibliothek), Tautulli (Wiedergaben,
 * zuletzt gesehen und Größe je Bibliothek, laufende Streams), Uptime Kuma (Status). Jede Quelle kann einzeln ausfallen:
 * dann fehlt ihr Wert (null) und `ausfaelle` nennt sie. Keine Tokens, E-Mail-Adressen, IP-Adressen oder fremden URLs.
 */

export interface ServerBibliothek extends Bibliothek {
  neu30: number | null;
  /** Wiedergaben insgesamt laut Tautulli */
  plays: number | null;
  /** Unix-Sekunden der letzten Wiedergabe */
  zuletzt: number | null;
  /** Bytes; Tautulli kennt die Größe nur bei Film-Bibliotheken */
  groesse: number | null;
  /** Personen mit Freigabe für diese Bibliothek */
  zugriff: number | null;
  standard: boolean;
  ausgeblendet: boolean;
  /** „bis 1080p“, „2160p, teils Remux“ (foyer.yaml) */
  qualitaet: string | null;
}

export interface ServerStream {
  person: string;
  /** Plex-ID der Person (für „Du“ auf der Startseite, nie angezeigt) */
  nutzerId: number | null;
  bibliothekId: number | null;
  /** Quelle in HDR oder Dolby Vision */
  hdr: boolean;
  /** Film oder Folge */
  titel: string;
  /** Serie bei Folgen, sonst leer */
  serie: string;
  /** „S1 · F9“ bei Folgen, Jahr bei Filmen */
  zusatz: string;
  /** ratingKey für das Poster (Film oder Serie), über /img/<key>/poster */
  poster: number | null;
  bibliothek: string;
  marke: Marke;
  /** App und Gerät, z. B. „Samsung · TV 2023“ */
  geraet: string;
  /** „1080p“ oder bei Umwandlung „1080p → 720p“ */
  aufloesung: string;
  /** Bild: „HEVC · SDR“, bei Umwandlung „HEVC → H.264“ */
  bild: string;
  /** Ton: „Dolby Digital 5.1“, bei Umwandlung „Dolby Digital 5.1 → AAC Stereo“ */
  ton: string;
  art: "direct play" | "copy" | "transcode" | string;
  /** Entscheidung je Spur: direct play, copy, transcode */
  bildArt: string;
  tonArt: string;
  /** Untertitel werden eingebrannt (kostet Umwandlung) */
  eingebrannt: boolean;
  /** Umwandlung mit Hardware */
  hardware: boolean;
  /** 0 bis 100 */
  fortschritt: number;
  /** Millisekunden */
  position: number | null;
  dauer: number | null;
  pausiert: boolean;
  /** kbit/s */
  bandbreite: number | null;
  extern: boolean;
  /** Bitrate der Datei und des Streams, kbit/s */
  bitrateQuelle: number | null;
  bitrateStream: number | null;
  /** Qualitätsstufe der App, z. B. „Original“ oder „4 Mbps 720p“ */
  profil: string;
  /** „MKV“ oder bei Umpacken „MKV → MPEGTS“ */
  container: string;
  /** App mit Version, z. B. „Plex for Samsung 2.9.1“ */
  app: string;
  /** IP des Players. Nur für die Admin-Seite; nie in Daten für andere (live.ts übernimmt sie nicht). */
  ip: string;
  /** Über das Plex-Relay (langsam, begrenzt) */
  relay: boolean;
  /** Verschlüsselte Verbindung */
  sicher: boolean;
}

export interface ServerJetzt {
  /** kbit/s aller Streams */
  bandbreite: number | null;
  streams: ServerStream[];
}

export interface ServerDaten {
  gruppen: { name: string; bibliotheken: ServerBibliothek[] }[];
  /** Personen mit Freigabe (Nenner für Zugriff) */
  personen: number | null;
  jetzt: ServerJetzt | null;
  status: Quelle<Status>;
  ausfaelle: string[];
  /** ISO-Zeit der Erhebung */
  stand: string;
}

// --- Tautulli ----------------------------------------------------------------------

const zahl = z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v)));
const text = z.union([z.string(), z.number(), z.null()]).optional().transform((v) => (v == null ? "" : String(v)));

const tabelleSchema = z.object({ data: z.array(z.looseObject({ section_id: zahl, section_type: text, plays: zahl, last_accessed: zahl })) });
const medienSchema = z.looseObject({ total_file_size: zahl });

type BibZahlen = Record<number, { plays: number | null; zuletzt: number | null; groesse: number | null }>;

/** Wiedergaben, letzte Wiedergabe und Größe je Bibliothek (1 h). Größe aus Tautullis Medien-Zwischenspeicher, bei Serien aus Plex; 0 heißt unbekannt. */
const bibliothekStatistik = () =>
  cache.hole<BibZahlen>("tautulli:bib-statistik", 3600_000, async () => {
    const t = tabelleSchema.parse(await tautulli("get_libraries_table", { length: 100 })).data.filter((r) => r.section_id !== null && r.section_id < 999999);
    const groessen = await parallel(t, 4, async (r) => {
      const g = medienSchema.parse(await tautulli("get_library_media_info", { section_id: r.section_id!, length: 1 })).total_file_size;
      // Tautulli summiert Serien nur, wenn jede Serie einzeln eingelesen wurde; dann zählt Plex selbst
      return g || (r.section_type === "show" ? (await serienGroesse(r.section_id!)).data : null);
    });
    return Object.fromEntries(t.map((r, i) => [r.section_id!, { plays: r.plays, zuletzt: r.last_accessed, groesse: groessen[i] || null }]));
  }, { timeoutMs: 120_000 });

const aktivitaetSchema = z.looseObject({
  total_bandwidth: zahl,
  sessions: z
    .array(
      z.looseObject({
        user_id: zahl,
        friendly_name: text,
        media_type: text,
        title: text,
        full_title: text,
        grandparent_title: text,
        parent_media_index: zahl,
        media_index: zahl,
        year: zahl,
        rating_key: zahl,
        grandparent_rating_key: zahl,
        library_name: text,
        section_id: zahl,
        product: text,
        platform: text,
        player: text,
        transcode_decision: text,
        video_decision: text,
        audio_decision: text,
        subtitle_decision: text,
        video_codec: text,
        stream_video_codec: text,
        video_dynamic_range: text,
        stream_video_dynamic_range: text,
        audio_codec: text,
        stream_audio_codec: text,
        audio_channels: zahl,
        stream_audio_channels: zahl,
        video_full_resolution: text,
        stream_video_full_resolution: text,
        transcode_hw_encoding: zahl,
        view_offset: zahl,
        duration: zahl,
        bandwidth: zahl,
        location: text,
        state: text,
        progress_percent: zahl,
        bitrate: zahl,
        stream_bitrate: zahl,
        quality_profile: text,
        container: text,
        stream_container: text,
        product_version: text,
        ip_address: text,
        relayed: zahl,
        secure: zahl,
      }),
    )
    .default([]),
});

/** „A“ oder „A → B“, wenn sich etwas ändert */
const pfeil = (von: string, nach: string) => (nach && von !== nach ? `${von} → ${nach}` : von);
const tonText = (codec: string, kanaele: number | null, sp: Sprache) => [codec ? codecName(codec) : "", kanalName(kanaele, sp.t)].filter(Boolean).join(" ");

/** Laufende Streams aus Tautulli `get_activity`; nur Anzeigewerte, keine IP-Adressen, Mail oder Dateipfade */
export function streamsAus(roh: unknown, sp: Sprache): ServerJetzt {
  const a = aktivitaetSchema.parse(roh);
  return {
    bandbreite: a.total_bandwidth,
    streams: a.sessions.map((s): ServerStream => {
      const folge = s.media_type === "episode";
      const bildVon = [s.video_codec ? codecName(s.video_codec) : "", s.video_dynamic_range].filter(Boolean).join(" · ");
      const bildNach = [s.stream_video_codec ? codecName(s.stream_video_codec) : "", s.stream_video_dynamic_range].filter(Boolean).join(" · ");
      return {
        person: sichererName(s.friendly_name, s.user_id ?? 0, sp.t),
        nutzerId: s.user_id,
        bibliothekId: s.section_id,
        hdr: /hdr|dolby|dovi/i.test(s.video_dynamic_range),
        titel: folge ? s.title : s.title || s.full_title,
        serie: folge ? s.grandparent_title : "",
        zusatz: folge ? [s.parent_media_index !== null ? sp.t.admin.staffelKurz(s.parent_media_index) : "", s.media_index !== null ? sp.t.admin.folgeKurz(s.media_index) : ""].filter(Boolean).join(" · ") : s.year ? String(s.year) : "",
        poster: (folge ? s.grandparent_rating_key : s.rating_key) ?? null,
        bibliothek: s.library_name,
        marke: marke(s.product, s.platform, s.player),
        geraet: [plattformName(s.platform, sp.t), s.player].filter((x, i, l) => x && l.indexOf(x) === i).join(" · "),
        aufloesung: s.transcode_decision === "transcode" && s.video_full_resolution !== s.stream_video_full_resolution ? `${s.video_full_resolution} → ${s.stream_video_full_resolution}` : s.stream_video_full_resolution || s.video_full_resolution,
        bild: s.video_decision === "transcode" ? pfeil(bildVon, bildNach) : bildVon,
        ton: s.audio_decision === "transcode" ? pfeil(tonText(s.audio_codec, s.audio_channels, sp), tonText(s.stream_audio_codec, s.stream_audio_channels, sp)) : tonText(s.audio_codec, s.audio_channels, sp),
        art: s.transcode_decision,
        bildArt: s.video_decision,
        tonArt: s.audio_decision,
        eingebrannt: s.subtitle_decision === "burn",
        hardware: !!s.transcode_hw_encoding,
        fortschritt: Math.min(100, Math.max(0, s.progress_percent ?? 0)),
        position: s.view_offset,
        dauer: s.duration,
        pausiert: s.state === "paused",
        bandbreite: s.bandwidth,
        extern: s.location === "wan",
        bitrateQuelle: s.bitrate,
        bitrateStream: s.stream_bitrate,
        profil: s.quality_profile,
        container: s.stream_container && s.stream_container !== s.container ? pfeil(s.container.toUpperCase(), s.stream_container.toUpperCase()) : s.container.toUpperCase(),
        app: [s.product, s.product_version].filter(Boolean).join(" "),
        ip: s.ip_address,
        relay: s.relayed === 1,
        sicher: s.secure === 1,
      };
    }),
  };
}

/**
 * Laufende Streams (30 s, wie `streamsJetzt`). `streng`: nie älter als 30 s, bei einem Ausfall von Tautulli ohne Daten statt mit dem
 * letzten Stand (cache.ts), für alles, was Personen ohne Freigabe sehen könnten.
 */
const jetztLaeuft = (streng = false) => cache.hole<ServerJetzt>("tautulli:aktivitaet", 30_000, async () => streamsAus(await tautulli("get_activity", {}, 8_000), sprache()), { streng });

// --- Zusammenbau -------------------------------------------------------------------

/** Zugriff je Bibliothek aus den Freigaben; null = alle Bibliotheken */
export function zugriffJe(nutzer: (number[] | null)[], id: number): number {
  return nutzer.filter((l) => l === null || l.includes(id)).length;
}

/** Gruppen der Verwaltung nach Art (und Merkmal `anime`), in dieser Reihenfolge; leere Gruppen fallen weg. Innerhalb: Reihenfolge der Bibliotheksliste. */
const GRUPPEN: { id: "filme" | "serien" | "anime" | "musik"; passt: (b: { typ: Bibliothek["typ"]; merkmale: Bibliothek["merkmale"] }) => boolean }[] = [
  { id: "filme", passt: (b) => b.typ === "movie" },
  { id: "serien", passt: (b) => b.typ === "show" && !b.merkmale.includes("anime") },
  { id: "anime", passt: (b) => b.typ === "show" && b.merkmale.includes("anime") },
  { id: "musik", passt: (b) => b.typ === "artist" },
];

/** Bibliotheken in Gruppen nach Art sortieren; leere Gruppen fallen weg */
export function gruppiere<T extends { typ: Bibliothek["typ"]; merkmale: Bibliothek["merkmale"] }>(libs: T[], t: Texte): { name: string; bibliotheken: T[] }[] {
  return GRUPPEN.map((g) => ({ name: t.admin.gruppen[g.id], bibliotheken: libs.filter(g.passt) })).filter((g) => g.bibliotheken.length > 0);
}

const qualitaet = (t: Texte, i?: BibliothekInfo) => i?.qualitaet ?? (i?.bis ? t.bibliothekenHilfe.bis(i.bis) : null);

function baue(bib: Bibliothek[], infos: readonly BibliothekInfo[], n30: Record<number, number> | null, stat: BibZahlen | null, nutzer: (number[] | null)[] | null, t: Texte): ServerDaten["gruppen"] {
  const info = new Map(infos.map((b) => [b.id, b]));
  return gruppiere(
    bib.map(
      (b): ServerBibliothek => ({
        ...b,
        neu30: n30 ? (n30[b.id] ?? 0) : null,
        plays: stat?.[b.id]?.plays ?? null,
        zuletzt: stat?.[b.id]?.zuletzt ?? null,
        groesse: stat?.[b.id]?.groesse ?? null,
        zugriff: nutzer ? zugriffJe(nutzer, b.id) : null,
        standard: !!info.get(b.id)?.standard,
        ausgeblendet: !!info.get(b.id)?.ausblenden,
        qualitaet: qualitaet(t, info.get(b.id)),
      }),
    ),
    t,
  );
}

export async function verwaltungServer(session: Session): Promise<ServerDaten> {
  if (fixtureMode()) {
    const [bib, status, infos] = await Promise.all([daten.bibliotheken(session, true), daten.status(), bibliothekenInfo()]);
    const jetzt = Math.floor(Date.now() / 1000);
    const stat: BibZahlen = Object.fromEntries(Object.entries(fx.bibliotheken).map(([id, x]) => [Number(id), { plays: x.plays, zuletzt: Math.floor(jetzt - x.vorTagen * 86400), groesse: x.groesse }]));
    const nutzer = admin.personen.map((p) => p.bibliotheken);
    return { gruppen: baue(bib.data ?? [], infos ?? [], admin.neu30, stat, nutzer, sprache().t), personen: nutzer.length, jetzt: streamsAus(fx.aktivitaet, sprache()), status, ausfaelle: [], stand: new Date().toISOString() };
  }

  const [bib, n30, stat, f, akt, status, infos] = await Promise.all([daten.bibliotheken(session, true), neu30(), bibliothekStatistik(), freigaben(), jetztLaeuft(), daten.status(), bibliothekenInfo()]);
  const { t } = sprache();
  const q = t.admin.quellen;
  const ausfaelle: string[] = [];
  if (!bib.ok) ausfaelle.push(q.eintrag(q.bibliotheken, fehlerText(bib)));
  if (!n30.ok) ausfaelle.push(q.eintrag(q.neu30, fehlerText(n30)));
  if (!stat.ok) ausfaelle.push(q.eintrag(q.wiedergabenGroesse, fehlerText(stat)));
  if (!f.ok) ausfaelle.push(q.eintrag(q.freigaben, fehlerText(f)));
  if (!akt.ok) ausfaelle.push(q.eintrag(q.laufendeStreams, fehlerText(akt)));
  const nutzer = f.data ? Object.values(f.data.nutzer) : null;
  return { gruppen: baue(bib.data ?? [], infos ?? [], n30.data ?? null, stat.data ?? null, nutzer, t), personen: nutzer?.length ?? null, jetzt: akt.data ?? null, status, ausfaelle, stand: new Date().toISOString() };
}

/**
 * Laufende Streams aus Tautulli (30 s), vor der Sichtbarkeitsprüfung. `streng` (Anzeige „Gerade läuft“ und ihre Bildfreigabe): ohne
 * frischen Stand null. Sonst bliebe ein Stream, der während eines Tautulli-Ausfalls endet, samt Bild stehen, mit `live.alleStreams` auch
 * für Personen ohne Freigabe. Die Verwaltung zeigt den letzten Stand weiter und meldet den Ausfall.
 */
export async function aktiveStreams(streng = false): Promise<ServerJetzt | null> {
  if (fixtureMode()) return streamsAus(fx.aktivitaet, sprache());
  return (await jetztLaeuft(streng)).data ?? null;
}

/** Laufende Streams für die Verwaltung, mit Postern aus sichtbaren Bibliotheken oder der Live-Freigabe. */
export async function laufendeStreams(): Promise<ServerJetzt | null> {
  const jetzt = await aktiveStreams();
  if (!jetzt || fixtureMode()) return jetzt;
  if (alleStreamsAn(instanz().live)) {
    // Mit alleStreams stehen alle Streams da, aber Bilder aus ausgeblendeten Bibliotheken gibt der Bild-Proxy nicht frei (live.ts)
    // Dieselbe Freigabe wie der Bild-Proxy (live-freigabe.ts); ohne auswertbares Plex gibt er nichts frei, dann auch hier keine Poster
    const f = await liveFreigabe();
    // `frei: null` heißt keine Einschränkung; nur ohne Freigabe (Plex nicht auswertbar) ist nichts frei
    const frei: ReadonlySet<number> | null = f ? f.frei : new Set();
    return frei === null ? jetzt : { ...jetzt, streams: jetzt.streams.map((s) => (s.poster !== null && (s.bibliothekId === null || !frei.has(s.bibliothekId)) ? { ...s, poster: null } : s)) };
  }
  const session = await getSession();
  const libs = new Set(session ? (await sichtbare(session)).map((b) => b.id) : []);
  const poster = await sichtbareTitel(jetzt.streams.map((s) => s.poster), libs);
  return { ...jetzt, streams: jetzt.streams.map((s) => s.poster !== null && !poster.has(s.poster) ? { ...s, poster: null } : s) };
}
