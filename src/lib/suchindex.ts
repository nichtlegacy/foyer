import { geraete, kacheln } from "@/content/geraete";
import type { Sprache } from "@/i18n";
import { ALLE_DIENSTE, type Dienste } from "./dienste";
import { PROBLEME } from "./hilfe";
import type { Treffer } from "./suche";
import { zugangWoerter, type Zugang } from "./bibliotheken";

/** Wie viele Geräte das leere Suchfeld vorschlägt */
const GERAETE_VORSCHLAG = 3;

/**
 * Grundstock der Suche: alle Anleitungen und die festen Seiten. Hilfeseiten kommen aus ihrem Verzeichnis dazu; `dienste` lässt aus, was einen fehlenden optionalen Dienst voraussetzt.
 * Der Index landet im HTML jeder Seite: ausgeloggt (`zugang` undefined) steht darin kein Bibliotheksname, sonst nur Namen und Merkmale der eigenen Bibliotheken.
 */
export function grundIndex(sprache: Sprache, zugang?: Zugang, dienste: Dienste = ALLE_DIENSTE): Treffer[] {
  const { t, locale } = sprache;
  const liste = kacheln(locale);
  return [
    // Leeres Suchfeld: nach den Problemen (top 0 bis PROBLEME - 1) die ersten Geräte mit Kachel, in der Reihenfolge von /geraete
    ...geraete(locale).map((g) => ({
      t: g.titel,
      s: t.suche.anleitung(t.geraete.kategorien[g.kategorie]),
      k: g.such,
      x: g.kurz,
      href: `/geraete/${g.slug}`,
      icon: g.nav,
      top: g.plate && liste.findIndex((k) => k.slug === g.slug) < GERAETE_VORSCHLAG ? PROBLEME + liste.findIndex((k) => k.slug === g.slug) : undefined,
    })),
    { t: t.suche.bibliotheken.titel, s: t.suche.bibliotheken.bereich, k: `${t.suche.bibliotheken.k} ${zugangWoerter(zugang)}`.trim(), href: "/bibliothek", icon: "file-text" },
    ...(dienste.seerr ? [{ t: t.suche.wuenschen.titel, s: t.suche.wuenschen.bereich, k: t.suche.wuenschen.k, href: "/bibliothek", icon: "file-text" }] : []),
    { t: t.suche.hilfeEintrag.titel, s: t.suche.hilfeEintrag.bereich, k: t.suche.hilfeEintrag.k, href: "/hilfe", icon: "life-buoy" },
  ];
}
