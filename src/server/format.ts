import type { Texte } from "@/i18n";
import type { Bewertung } from "@/lib/typen";

/** Textformate für Metazeilen: rein, damit sie sich testen lassen. */

/** "1 Std. 44 Min.", "2 Std.", "29 Min."; "0 Std." fällt weg */
export function dauerText(ms: number | null, t: Texte): string | null {
  if (!ms || ms < 30_000) return null;
  const min = Math.round(ms / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return t.format.stundenMinuten(h, m);
}

/** "2026 · 1 Std. 44 Min." (Altersfreigaben gibt es bewusst nicht) */
export const filmMeta = (jahr: number | null, ms: number | null, t: Texte) => [jahr ? String(jahr) : null, dauerText(ms, t)].filter(Boolean).join(" · ");

/** "Staffel 2 · 2 neue Folgen", Staffel 0 heißt "Specials" */
export function serienMeta(staffel: number | null, neu: number, t: Texte): string {
  const s = staffel === null ? null : staffel === 0 ? t.format.specials : t.format.staffel(staffel);
  return [s, t.format.neueFolgen(neu)].filter(Boolean).join(" · ");
}

export { mische } from "@/lib/karussell";

/**
 * Aus Plex `Rating[]`, ein Anbieter je Titel (Abdeckung gemessen 08.11.2026 an je 150 Titeln):
 * - Filme: Rotten Tomatoes mit Tomatometer (Kritik) und Popcornmeter (Publikum), sonst IMDb, sonst TMDB.
 * - Serien: IMDb (bei allen vorhanden), sonst TMDB. Rotten Tomatoes fehlt bei den meisten Serien.
 * Plex liefert Rotten Tomatoes und TMDB als Zehntel (8.9 = 89 %), das Bild sagt ripe/rotten bzw. upright/spilled.
 */
export function bewertungenAus(r: { image?: string; value?: number; type?: string }[] | undefined, typ: "movie" | "show" | string): Bewertung[] {
  const finde = (praefix: string, art: string) => r?.find((x) => x.image?.startsWith(praefix) && x.type === art && typeof x.value === "number" && x.value > 0);
  const prozent = (v: number) => Math.round(v * 10);
  const kritik = finde("rottentomatoes://", "critic");
  const publikum = finde("rottentomatoes://", "audience");
  if (typ === "movie" && (kritik || publikum)) {
    const out: Bewertung[] = [];
    if (kritik) out.push({ quelle: "rt", wert: prozent(kritik.value!), positiv: kritik.image!.endsWith(".ripe") });
    if (publikum) out.push({ quelle: "rt-publikum", wert: prozent(publikum.value!), positiv: publikum.image!.endsWith(".upright") });
    return out;
  }
  const imdb = finde("imdb://", "audience");
  if (imdb) return [{ quelle: "imdb", wert: Math.round(imdb.value! * 10) / 10 }];
  const tmdb = finde("themoviedb://", "audience");
  return tmdb ? [{ quelle: "tmdb", wert: prozent(tmdb.value!) }] : [];
}
