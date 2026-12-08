import type { Format, Texte } from "@/i18n";

/**
 * Sammlungen einer Bibliothek als flache Liste (0.1.0). Gruppen nach Kometa-Präfix gibt es erst nach 0.1.0 (docs/pages.md).
 * Rein und ohne Zugangsdaten, damit es sich testen lässt.
 */
export interface Roh {
  ratingKey: string;
  titel: string;
  /** titleSort aus Plex */
  sortTitel: string;
  anzahl: number;
  typ: "movie" | "show" | "episode";
  /** Name der Bibliothek */
  bibliothek: string;
}

/** Titel ohne Beachtung der Schreibweise (Ausblenden und Anpinnen vergleichen so) */
export const titelSchluessel = (titel: string): string => titel.trim().toLowerCase();

/**
 * Leere Sammlungen fallen weg. Angepinnte (`oben`, Titel ohne Beachtung der Schreibweise) stehen in der Reihenfolge von `oben` vorn,
 * der Rest nach Titel sortiert (in der Sortierung der Sprache). Ausgeblendetes muss der Aufrufer vorher entfernt haben:
 * ausgeblendet schlägt angepinnt.
 */
export function flach(roh: readonly Roh[], f: Format, oben: readonly string[] = []): Roh[] {
  const rang = new Map<string, number>();
  oben.forEach((t, i) => rang.has(titelSchluessel(t)) || rang.set(titelSchluessel(t), i));
  const platz = (r: Roh) => rang.get(titelSchluessel(r.titel)) ?? Infinity;
  return roh
    .filter((r) => r.anzahl > 0)
    .sort((a, b) => (platz(a) === platz(b) ? 0 : platz(a) < platz(b) ? -1 : 1) || f.vergleich(a.titel, b.titel, { numeric: true, sensitivity: "base" }));
}

/** „219 Filme“, „1 Serie“, „250 Folgen“ */
export function zaehlText(anzahl: number, typ: Roh["typ"], t: Texte): string {
  return typ === "movie" ? t.sammlungen.film(anzahl) : typ === "show" ? t.sammlungen.serie(anzahl) : t.sammlungen.folge(anzahl);
}
