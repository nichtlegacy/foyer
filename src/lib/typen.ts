/**
 * Datenvertrag zwischen Server (src/server/daten.ts) und Oberfläche. Alles hier ist schon für den Browser
 * bestimmt: keine Tokens, Bild-URLs nur über den eigenen Proxy (/img/...) oder /fixtures.
 */
import type { ArtId } from "@/components/arten";
import type { Merkmal } from "./bibliotheken";

/** Ergebnis einer Quelle: Laden, Fehler und echte Null bleiben unterscheidbar (docs/architecture.md). */
export type Quelle<T> =
  | { ok: true; data: T; stand: string }
  | { ok: false; fehler: string; data?: T; stand?: string };

export interface Slide {
  ratingKey: string;
  titel: string;
  /** "2026 · 1 Std. 44 Min." oder "Staffel 2 · 2 neue Folgen" */
  meta: string;
  summary: string | null;
  art: string;
  poster: string;
  typ: "movie" | "show";
  /** „In Plex ansehen“: Plex Web des Servers mit Server-ID und Schlüssel, ohne Token */
  href?: string;
  /** Bewertungen aus Plex, ein Anbieter je Titel: Filme Rotten Tomatoes, Serien IMDb */
  bewertungen?: Bewertung[];
  /** Hinzugefügt (Unix-Sekunden), für „das Frischeste zuerst“ */
  hinzugefuegt?: number;
}

/**
 * imdb: 0–10 mit einer Nachkommastelle; tmdb: Nutzerwertung in Prozent (wie auf TMDB);
 * rt: Tomatometer (Kritik) bzw. rt-publikum: Popcornmeter, beide in Prozent, positiv = „ripe“ bzw. „upright“
 */
export type Bewertung =
  | { quelle: "imdb"; wert: number }
  | { quelle: "tmdb"; wert: number }
  | { quelle: "rt" | "rt-publikum"; wert: number; positiv: boolean };

export interface Bibliothek {
  id: number;
  name: string;
  typ: "movie" | "show" | "artist";
  /** Merkmale aus foyer.yaml (z. B. für das Zeichen) */
  merkmale: readonly Merkmal[];
  anzahl: number;
  /** Folgen (Serien) oder Titel (Musik) */
  folgen: number | null;
  /** Neu in 7 Tagen: Filme, bei Serien Folgen */
  neu7: number;
}

/** Ein Titel im Regal einer Bibliothek: nur Titel und Poster über den Bild-Proxy */
export interface RegalTitel {
  ratingKey: string;
  titel: string;
  poster: string;
  /** Titel in Plex Web */
  href: string;
}

/** Bibliothek samt ihrer zuletzt hinzugefügten Titel (Seite „Bibliothek“, nur angemeldet) */
export type Regal = Bibliothek & { titel: RegalTitel[]; /** Bibliothek in Plex Web */ href: string };

export interface Wiedergaben {
  /** ISO-Daten, ältester zuerst, 30 Tage */
  tage: string[];
  gesamt: number[];
  serien: number[];
  filme: number[];
  /** Eigene Wiedergaben, nur angemeldet */
  du?: number[];
}

export interface Beliebt {
  titel: string;
  poster: string;
  /** Link nach Plex */
  href: string;
  personen: number;
  plays: number;
  /** Geschaute Zeit in Sekunden */
  sekunden: number;
}

/** „Gerade beliebt“, je eine Rangliste nach Personen, Wiedergaben und Spielzeit */
export type BeliebtNach = "personen" | "plays" | "sekunden";
export type BeliebtListen = Record<BeliebtNach, Beliebt[]>;

/** Markenfläche für ein Gerät in „Deine Geräte“ */
export type Marke = "chrome" | "edge" | "firefox" | "safari" | "appletv" | "ios" | "mac" | "windows" | "android" | "androidtv" | "firetv" | "samsung" | "lg" | "playstation" | "infuse" | "plezy" | "unbekannt";

/** "o" original, "a" Ton umgewandelt, "v" Bild umgewandelt */
export type Entscheidung = "o" | "a" | "v";

export interface GeraetNutzung {
  id: string;
  name: string;
  app: string;
  marke: Marke;
  /** Wiedergaben in 90 Tagen */
  plays: number;
  /** Für wie viele davon die Stream-Daten ausgewertet wurden (bildOriginal, tonOriginal, seq beziehen sich darauf) */
  analysiert?: number;
  /** Neueste zuerst, höchstens 30 */
  seq: Entscheidung[];
  bildOriginal: number;
  tonOriginal: number;
  /** Signalweg der neuesten Wiedergabe mit Stream-Daten; null, wenn keine Daten da sind (dann kein Signalweg) */
  beispiel: {
    /** leer, wenn der Inhaltsfilter den Titel verbirgt */
    titel: string;
    /** [in der Datei, bei dir, unverändert] */
    bild: [string, string, boolean];
    ton: [string, string, boolean];
  } | null;
  /** Titel, bei denen das Bild umgewandelt wurde (Hinweis „liegt an der Datei“) */
  bildUmgewandeltBei: string[];
}

export type Fenster = "24h" | "7d" | "30d";

/** Ein Monitor aus Uptime Kuma; Name, Text, Link und Zeichen stehen in foyer.yaml (`kuma.dienste`) */
export interface Dienst {
  id: string;
  name: string;
  beschreibung?: string;
  url?: string;
  /** Name eines mitgelieferten Zeichens (plex, seerr, tautulli); sonst ein neutrales Symbol */
  zeichen?: string;
  /** „unbekannt“: Kuma liefert für diesen Monitor keinen Heartbeat */
  aktuell: "up" | "down" | "unbekannt";
  /** null: keine Messung für diesen Monitor */
  fenster: Record<Fenster, { pct: number; bars: number[] }> | null;
}

export interface Status {
  dienste: Dienst[];
}

export interface Sammlung {
  ratingKey: string;
  titel: string;
  anzahl: number;
  typ: "movie" | "show" | "episode";
  /** Poster über den eigenen Bild-Proxy (/img/...) oder /fixtures */
  poster: string;
  /** „In Plex ansehen“: die Sammlung in Plex Web des Servers, ohne Token */
  href: string;
}

/** Zahl im Zeitraum und im Zeitraum davor (gleich lang), für den Vergleich in den Kopfzahlen */
export interface Vergleich {
  jetzt: number;
  vorher: number;
}

export interface VerlaufPunkt {
  /** Anfang des Tags bzw. Monats als ISO-Datum (YYYY-MM-DD) */
  von: string;
  plays: number;
  /** Davon Folgen und Filme */
  folgen: number;
  filme: number;
  sekunden: number;
  /** Teilmonat am Rand des Zeitraums: nur ab `von` bzw. bis heute gezählt */
  teil?: "anfang" | "ende";
}

export interface PosterTitel {
  titel: string;
  plays: number;
  /** Geschaute Zeit im Zeitraum */
  sekunden: number;
  poster: string;
  /** Titel in Plex Web */
  href: string;
}

export interface Anteil {
  name: string;
  /** Medienart (Filme, Serien, Anime): feste Farbe und Icon, siehe src/components/arten.ts */
  art?: ArtId;
  plays: number;
  /** Markenfläche (Geräte) */
  marke?: Marke;
}

export interface Marathon {
  /** ISO-Datum des Tages */
  datum: string;
  sekunden: number;
  /** Verschiedene Titel an dem Tag */
  titel: number;
  /** Serie oder Film, der den Tag dominiert */
  haupt: string;
}

/** Statistik „Du“ für 30 oder 365 Tage. Alles gehört der angemeldeten Person; keine Namen anderer. */
export interface DuStatistik {
  tage: 30 | 365;
  stunden: Vergleich;
  plays: Vergleich;
  /** Je Tag (30) bzw. Monat (365), ältester zuerst */
  verlauf: VerlaufPunkt[];
  /** [Wochentag Mo bis So][Stunde 0 bis 23] Wiedergaben */
  heatmap: number[][];
  /** „Meist sonntags gegen 20 Uhr“, null bei zu wenig Wiedergaben */
  heatmapSatz: string | null;
  serien: PosterTitel[];
  filme: PosterTitel[];
  /** Filme, Serien, Anime nach Wiedergaben (nur sichtbare Bibliotheken) */
  arten: Anteil[];
  geraete: Anteil[];
  /** Wiedergaben im Original (Direct Play und Direct Stream) und umgewandelt */
  qualitaet: { original: number; umgewandelt: number; direkt: number; kopie: number };
  /** Geräte, auf denen umgewandelt wurde, die meisten zuerst (höchstens drei) */
  umgewandeltAuf: { name: string; marke: Marke; plays: number; umgewandelt: number }[];
  /** Wiedergaben nach Auflösung der Datei: 4K, 1080p, 720p, SD */
  aufloesung: Anteil[];
  /** Nur Server: meiste Streams gleichzeitig im Zeitraum (Unix-Sekunden) */
  spitze: { anzahl: number; start: number } | null;
  marathon: Marathon | null;
  /** Serie mit den meisten verschiedenen Folgen */
  meisteFolgen: { serie: string; folgen: number; poster: string | null; href: string | null } | null;
}

/** Wochentag (0 = Montag) und Stunde in der Zeitzone der Instanz (FOYER_TIMEZONE) */
export interface Zeitpunkt {
  tag: number;
  stunde: number;
}

/** Kennzahlen der Startseite für 30 Tage, nur Filme und Folgen */
export interface ZahlTeil {
  stunden: number;
  /** Anteil Direct Play und Direct Stream, 0 bis 1; ohne Wiedergaben null */
  original: number | null;
  /** Wann am meisten geschaut wird; zu wenig Daten: null */
  zeit: Zeitpunkt | null;
}

export interface Kennzahlen {
  alle: ZahlTeil;
  du: ZahlTeil;
  /** Höchstzahl gleichzeitiger Streams in 30 Tagen (Unix-Sekunden des Beginns) */
  spitze: { anzahl: number; start: number } | null;
  /** Streams, die gerade laufen; unbekannt: null */
  jetzt: number | null;
}

/** Startseite „Gerade auf <Name>“: ein laufender Stream ohne Person und ohne Gerätenamen */
export interface LiveStream {
  /** stabil, solange derselbe Stream läuft (Titel und Gerät), für Schlüssel und Fortschritt */
  id: string;
  titel: string;
  serie: string;
  zusatz: string;
  poster: string | null;
  hintergrund: string | null;
  marke: Marke;
  /** „Apple TV“, „Samsung-Fernseher“: nur die Marke, nie der Gerätename */
  geraet: string;
  /** „1080p“, „4K“ */
  aufloesung: string;
  hdr: boolean;
  /** Datei unverändert (Direct Play oder Direct Stream) */
  original: boolean;
  pausiert: boolean;
  /** Millisekunden, Stand der Abfrage */
  position: number | null;
  dauer: number | null;
  /** der eigene Stream */
  du: boolean;
}

export interface Live {
  streams: LiveStream[];
  /** Unix-Millisekunden der Abfrage */
  stand: number;
}

/** „Zuletzt gewünscht“ auf der Startseite: ein Wunsch aus Seerr, ohne Person */
export interface WunschKarte {
  tmdbId: number;
  titel: string;
  jahr: string;
  art: "movie" | "tv";
  stand: "wartet" | "arbeit" | "teilweise" | "verfuegbar";
  /** /wunschbild/<datei> oder null */
  poster: string | null;
  /** Titelseite in Seerr */
  href?: string;
  /** Wann gewünscht, z. B. „gestern“ */
  wann: string;
}

/** Ein Titel in „Zuletzt hinzugefügt“ (Startseite) */
export interface NeuKarte {
  ratingKey: string;
  titel: string;
  /** Film: Jahr; Serie: Staffel und neue Folgen */
  zeile: string;
  poster: string;
  /** Titel in Plex Web */
  href: string;
  /** Wann hinzugefügt, z. B. „gestern“ */
  wann: string;
}

/** „Zuletzt hinzugefügt“: eine Reihe je Bibliothek oder je Art (`zuletzt.modus`), `name` ist die fertige Überschrift */
export interface NeuReihe {
  art: "movie" | "show";
  name: string;
  titel: NeuKarte[];
}
