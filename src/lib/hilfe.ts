import { hilfeSeiten, type HilfeSeite } from "@/content/hilfe";
import type { Sprache } from "@/i18n";
import { ALLE_DIENSTE, type Dienste } from "./dienste";
import { hatMerkmal, zugangWoerter, type Zugang } from "./bibliotheken";
import type { Treffer } from "./suche";

/** Wie viele Probleme das leere Suchfeld vorschlägt (danach folgen die Geräte, siehe suchindex.ts) */
export const PROBLEME = 4;

/** Zusatz-Suchwörter einer Seite für diese Person (leer ausgeloggt oder ohne passende Bibliothek) */
function extraWoerter(h: HilfeSeite, zugang?: Zugang): string {
  const e = h.extra;
  if (!e || !zugang) return "";
  const k = !e.merkmale || hatMerkmal(zugang, e.merkmale) ? (e.k ?? "") : "";
  return [k, e.namen ? zugangWoerter(zugang) : ""].filter(Boolean).join(" ");
}

/**
 * Suchtreffer der Hilfeseiten. `zugang`: die Bibliotheken der Sitzung (src/lib/bibliotheken.ts), undefined = ausgeloggt. Bibliotheksbezogene
 * Suchwörter (`extra`) nur mit passender Bibliothek. `dienste`: Seiten, die einen fehlenden Dienst voraussetzen, fehlen.
 */
export function hilfeIndex(sprache: Sprache, zugang?: Zugang, dienste: Dienste = ALLE_DIENSTE): Treffer[] {
  const { t, locale } = sprache;
  const seiten = hilfeSeiten(locale, dienste);
  // Häufig gesucht: die Seiten mit `symptom` sind die häufigen Probleme (docs/content.md), in der Reihenfolge des Verzeichnisses
  const probleme = seiten.filter((h) => h.symptom).slice(0, PROBLEME);
  return seiten.map((h) => ({
    t: h.titel,
    s: t.suche.hilfe(t.hilfe.bereiche[h.bereich]),
    k: [h.k, extraWoerter(h, zugang)].filter(Boolean).join(" "),
    x: h.kurz,
    href: `/hilfe/${h.slug}`,
    icon: "life-buoy",
    top: probleme.includes(h) ? probleme.indexOf(h) : undefined,
  }));
}
