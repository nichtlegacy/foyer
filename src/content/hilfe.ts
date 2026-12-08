/**
 * Hilfeseiten: die Struktur, die für jede Sprache gleich ist (Slug, Bereich, Verweise, Dienst, Symbol, Bibliotheksbezug).
 * Titel, Kurzsatz, Suchwörter und Symptome stehen je Sprache in src/content/<sprache>/hilfe.ts, der Text je Seite in
 * src/content/<sprache>/hilfe/<slug>.mdx (docs/content.md → Help, docs/translations.md).
 * Bereiche (bereich): wiedergabe, wuensche, konto, geraete, stoerungen; ihre Namen stehen im Wörterbuch (hilfe.bereiche).
 *
 * Sichtbarkeit: Titel, `kurz`, `k` und Symptome sind für alle lesbar (ausgeloggt, in der Suche, in Metadaten)
 * und nennen deshalb keine Bibliothek beim Namen. Was nur zu bestimmten Bibliotheken gehört, steht in `extraK`
 * (nur für Personen mit passender Bibliothek in der Suche, Bedingung in `extra`) und im MDX hinter <MitBibliothek> (src/components/zugang.tsx).
 */
import type { Locale } from "@/i18n/locales";
import type { Merkmal } from "@/lib/bibliotheken";
import { ALLE_DIENSTE, type DienstName, type Dienste } from "@/lib/dienste";
import { inhalte } from ".";

export type HilfeBereich = "wiedergabe" | "wuensche" | "konto" | "geraete" | "stoerungen";

/** Was für alle Sprachen gleich ist */
export interface HilfeStruktur {
  slug: string;
  bereich: HilfeBereich;
  /** Verwandte Seiten (Slugs) unter dem Text. Ohne Angabe: andere Seiten desselben Bereichs. */
  siehe?: string[];
  /** Lucide-Icon (kebab-case, z. B. "loader", Namen aus src/lib/icons.ts): die Seite erscheint in der Auswahl „Was ist los?“ oben auf /hilfe (höchstens 8) */
  symptomIcon?: string;
  /**
   * Bedingung für die Zusatz-Suchwörter nur für Angemeldete (`extraK` der Sprache): nur mit einer Bibliothek mit einem dieser `merkmale`
   * (ohne Angabe: für alle Angemeldeten); `namen`: dazu die Namen und Merkmale der eigenen Bibliotheken (Merkmale setzt foyer.yaml, nie Plex-IDs)
   */
  extra?: { merkmale?: Merkmal[]; namen?: boolean };
  /**
   * Setzt einen optionalen Dienst voraus (Seerr). Ohne ihn gibt es die Seite nicht: Direktaufruf 404, nicht in Suche, Übersichten
   * und „Weiterlesen“. Die Texte nennen den Dienst, deshalb nicht umschreiben, sondern die Seite auslassen.
   */
  dienst?: DienstName;
}

/** Was je Sprache übersetzt wird (src/content/<sprache>/hilfe.ts) */
export interface HilfeText {
  titel: string;
  /** Ein Satz, worum es geht (Liste und Suche) */
  kurz: string;
  /** Zusätzliche Suchwörter, auch englisch und umgangssprachlich */
  k?: string;
  /** Zusätzliche Suchwörter nur für Angemeldete, Bedingung in `extra` der Struktur */
  extraK?: string;
  /** Kurzer Name des Symptoms (2 bis 4 Wörter), Ursache in einem Satz, 3 bis 4 Schritte als kurzer Satz mit Fettdruck vorn */
  symptom?: { name: string; ursache: string; schritte: string[] };
}

/** Eine Seite in einer Sprache */
export interface HilfeSeite extends HilfeStruktur {
  titel: string;
  kurz: string;
  k?: string;
  symptom?: HilfeText["symptom"] & { icon: string };
  /** Wie in der Struktur, dazu die Suchwörter `k` */
  extra?: NonNullable<HilfeStruktur["extra"]> & { k?: string };
}

export const BEREICHE: Record<HilfeBereich, { icon: string }> = {
  wiedergabe: { icon: "circle-play" },
  wuensche: { icon: "hand-heart" },
  konto: { icon: "user-round" },
  geraete: { icon: "monitor-smartphone" },
  stoerungen: { icon: "activity" },
};

export const HILFE: HilfeStruktur[] = [
  { slug: "film-ruckelt", bereich: "wiedergabe", siehe: ["direct-play", "bild-unscharf", "film-startet-nicht", "plex-nicht-erreichbar"], symptomIcon: "loader" },
  { slug: "bild-unscharf", bereich: "wiedergabe", siehe: ["direct-play", "4k-hdr", "film-ruckelt"] },
  { slug: "untertitel", bereich: "wiedergabe", siehe: ["sprache-tonspur", "direct-play", "ton-probleme"], symptomIcon: "captions" },
  { slug: "ton-probleme", bereich: "wiedergabe", siehe: ["sprache-tonspur", "surround-ton", "direct-play"], symptomIcon: "volume-x" },
  { slug: "sprache-tonspur", bereich: "wiedergabe", siehe: ["untertitel", "ton-probleme", "wunsch-kommt-nicht-an"], symptomIcon: "languages", extra: { merkmale: ["anime"] } },
  { slug: "direct-play", bereich: "wiedergabe", siehe: ["film-ruckelt", "bild-unscharf", "untertitel", "ton-probleme"] },
  { slug: "seerr-wuenschen", bereich: "wuensche", siehe: ["wunsch-status", "wunsch-kommt-nicht-an", "seerr-laedt-nicht"], dienst: "seerr" },
  { slug: "wunsch-kommt-nicht-an", bereich: "wuensche", siehe: ["wunsch-status", "seerr-wuenschen", "bibliotheken-fehlen"], dienst: "seerr", symptomIcon: "clock" },
  { slug: "wunsch-status", bereich: "wuensche", siehe: ["wunsch-kommt-nicht-an", "seerr-wuenschen"], dienst: "seerr" },
  { slug: "film-startet-nicht", bereich: "wiedergabe", siehe: ["tv-ladekreis", "film-ruckelt", "plex-nicht-erreichbar"], symptomIcon: "circle-alert", extra: { merkmale: ["experimentell"] } },
  { slug: "welche-bibliothek", bereich: "wuensche", siehe: ["bibliotheken-fehlen", "seerr-wuenschen", "film-startet-nicht"], extra: { namen: true } },
  { slug: "einladung-annehmen", bereich: "konto", siehe: ["server-fehlt-in-app", "welche-app", "privatsphaere"] },
  { slug: "server-fehlt-in-app", bereich: "konto", siehe: ["einladung-annehmen", "plex-nicht-erreichbar", "bibliotheken-fehlen"], symptomIcon: "server-off" },
  { slug: "bibliotheken-fehlen", bereich: "konto", siehe: ["welche-bibliothek", "server-fehlt-in-app", "wunsch-kommt-nicht-an"], extra: { namen: true } },
  { slug: "plex-konto-abo", bereich: "konto", siehe: ["einladung-annehmen", "privatsphaere", "welche-app"] },
  { slug: "privatsphaere", bereich: "konto", siehe: ["plex-konto-abo", "welche-app"] },
  { slug: "welche-app", bereich: "geraete", siehe: ["tv-ladekreis", "film-ruckelt", "privatsphaere"] },
  { slug: "tv-ladekreis", bereich: "geraete", siehe: ["film-startet-nicht", "plex-nicht-erreichbar", "welche-app", "film-ruckelt"], symptomIcon: "tv" },
  { slug: "4k-hdr", bereich: "geraete", siehe: ["bild-unscharf", "surround-ton", "film-ruckelt"], extra: { merkmale: ["4k"] } },
  { slug: "surround-ton", bereich: "geraete", siehe: ["ton-probleme", "4k-hdr"] },
  { slug: "plex-nicht-erreichbar", bereich: "stoerungen", siehe: ["server-fehlt-in-app", "tv-ladekreis", "seerr-laedt-nicht"] },
  { slug: "seerr-laedt-nicht", bereich: "stoerungen", siehe: ["seerr-wuenschen", "plex-nicht-erreichbar"], dienst: "seerr" },
];

/** Die Seiten dieser Sprache, Struktur und Text zusammengesetzt */
export function hilfe(locale: Locale): HilfeSeite[] {
  const texte = inhalte(locale).hilfe;
  return HILFE.map(({ symptomIcon, extra, ...s }) => {
    const { extraK, symptom, ...t } = texte[s.slug];
    return {
      ...s,
      ...t,
      ...(symptom && symptomIcon && { symptom: { ...symptom, icon: symptomIcon } }),
      ...((extra || extraK) && { extra: { ...extra, ...(extraK && { k: extraK }) } }),
    };
  });
}

/** Die Seiten, die es mit diesen Diensten gibt (Verzeichnis, Suche, Übersichten, Direktaufruf: überall dieselbe Liste) */
export const hilfeSeiten = (locale: Locale, dienste: Dienste = ALLE_DIENSTE): HilfeSeite[] => hilfe(locale).filter((h) => !h.dienst || dienste[h.dienst]);

/** Bis zu vier verwandte Seiten für „Weiterlesen“, nur aus den Seiten, die es gibt */
export function verwandte(h: HilfeSeite, locale: Locale, dienste: Dienste = ALLE_DIENSTE): HilfeSeite[] {
  const da = hilfeSeiten(locale, dienste);
  const liste = h.siehe ? h.siehe.map((s) => da.find((x) => x.slug === s)) : da.filter((x) => x.bereich === h.bereich && x.slug !== h.slug);
  return liste.filter((x): x is HilfeSeite => !!x).slice(0, 4);
}
