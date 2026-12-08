import type { Locale } from "@/i18n/locales";
import { GERAETE, type Geraet } from "@/lib/geraete";
import { inhalte } from ".";

/**
 * Die Geräte in dieser Sprache (Struktur aus src/lib/geraete.ts, Titel und Suchwörter aus der Sprache), in der Reihenfolge von GERAETE.
 * Nur serverseitig importieren: das zieht alle Inhalte der Sprache nach sich. Client-Komponenten bekommen die Daten als Props.
 */
export const geraete = (locale: Locale): Geraet[] => {
  const texte = inhalte(locale).geraete;
  return GERAETE.map((g) => ({ ...g, ...texte[g.slug] }));
};
export const geraet = (slug: string, locale: Locale) => geraete(locale).find((g) => g.slug === slug);
export const kacheln = (locale: Locale) => geraete(locale).filter((g) => g.plate);
