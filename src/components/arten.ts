import { Film, Swords, Tv } from "lucide-react";

/**
 * Medienarten: ein Icon und eine Farbe je Art, überall gleich (Bibliotheken auf der Startseite, Statistik, Verwaltung).
 * Die Farben stehen als Tokens in globals.css (`--art-*`), siehe DESIGN.md → Icons and brands.
 */
export type ArtId = "serien" | "filme" | "anime";
export const ART: Record<ArtId, { Icon: typeof Film; farbe: string }> = {
  serien: { Icon: Tv, farbe: "var(--art-serien)" },
  filme: { Icon: Film, farbe: "var(--art-filme)" },
  anime: { Icon: Swords, farbe: "var(--art-anime)" },
};
