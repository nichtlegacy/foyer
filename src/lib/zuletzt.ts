import { sichtbareVon, type BibliothekInfo } from "./bibliotheken";

/**
 * „Zuletzt hinzugefügt“ (Startseite), rein und ohne Zugangsdaten: welche Reihen es gibt und wie ihr Inhalt entsteht.
 * Modus `bibliotheken`: je Bibliothek eine Reihe mit ihrem Plex-Titel. Modus `gemischt`: eine Reihe „Filme“ und eine „Serien“ über
 * alle gewählten Bibliotheken. Gewählt sind freigegebene, nicht ausgeblendete Bibliotheken mit `zuletzt` (Standard: Filme und Serien).
 */
export const ZULETZT_MODI = ["bibliotheken", "gemischt"] as const;
export type ZuletztModus = (typeof ZULETZT_MODI)[number];

export interface Reihenplan {
  art: "movie" | "show";
  /** Plex-Titel der Bibliothek; null im Modus `gemischt` (die Seite nennt dann „Filme“ bzw. „Serien“) */
  name: string | null;
  /** Bibliotheken, aus denen die Reihe entsteht, in Listenreihenfolge */
  libs: BibliothekInfo[];
}

/** Die Reihen für eine Person in Anzeigereihenfolge (Modus `gemischt`: Filme vor Serien); Reihen ohne Titel streicht erst die Ausgabe */
export function reihenplan(modus: ZuletztModus, infos: readonly BibliothekInfo[], libs: readonly number[]): Reihenplan[] {
  const gewaehlt = sichtbareVon(infos, libs).filter((b) => b.zuletzt && b.typ !== "artist");
  if (modus === "bibliotheken") return gewaehlt.map((b) => ({ art: b.typ as "movie" | "show", name: b.name, libs: [b] }));
  return (["movie", "show"] as const).flatMap((art) => {
    const von = gewaehlt.filter((b) => b.typ === art);
    return von.length ? [{ art, name: null, libs: von }] : [];
  });
}

/**
 * Titel mehrerer Bibliotheken zu einer Reihe: neueste zuerst, jeder Titel nur einmal (gleiche Plex-GUID, sonst Rating-Key, der nie
 * übereinstimmt). Behalten wird der neueste Eintrag; bei Gleichstand der aus der früheren Bibliothek. Die Inhaltsfilter der Person
 * greifen vorher je Bibliothek, so verdrängt ein verborgener Eintrag nie einen sichtbaren.
 */
export function mische<T extends { ratingKey: string; guid?: string; addedAt: number }>(je: readonly (readonly T[])[], max: number): T[] {
  const sortiert = je.flat().sort((a, b) => b.addedAt - a.addedAt); // Array.sort ist stabil: Gleichstand behält die Listenreihenfolge
  const gesehen = new Set<string>();
  return sortiert.filter((n) => {
    const schluessel = n.guid ?? `rk:${n.ratingKey}`;
    if (gesehen.has(schluessel)) return false;
    gesehen.add(schluessel);
    return true;
  }).slice(0, max);
}
