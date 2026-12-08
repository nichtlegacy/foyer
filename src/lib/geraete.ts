import type { BrandId } from "./brands";

/** Eine Anleitung je Gerät oder App. Struktur hier (client-sicher, ohne Texte), Titel und Suchwörter in src/content/<sprache>/geraete.ts, Inhalt in src/content/<sprache>/anleitungen/<slug>.mdx, Bilder in public/anleitungen/<slug>/. */
export type Kategorie = "fernseher" | "handy" | "konsole" | "rechner" | "apps" | "konto";

export interface Plate {
  bg: string;
  light?: boolean;
  /** Zeichen mit Höhe in px (Kachel 104 px hoch) und optionaler eigener Farbe. */
  logos: [BrandId, number, string?][];
}

/** Was für alle Sprachen gleich ist */
export interface GeraetBasis {
  slug: string;
  kategorie: Kategorie;
  /** Einfarbiges Zeichen in der Seitennavigation; "tv" und "shield" sind Lucide-Icons. */
  nav: BrandId | "tv" | "shield";
  plate?: Plate;
}

/** Was je Sprache übersetzt wird (src/content/<sprache>/geraete.ts) */
export interface GeraetText {
  titel: string;
  kurz: string;
  /** Suchwörter, die Leute statt des Titels tippen (Suche, nichts auf der Seite) */
  such?: string;
}

export type Geraet = GeraetBasis & GeraetText;

export const GERAETE: GeraetBasis[] = [
  { slug: "samsung", kategorie: "fernseher", nav: "tv", plate: { bg: "#1428A0", logos: [["samsung", 20]] } },
  { slug: "lg", kategorie: "fernseher", nav: "tv", plate: { bg: "#A50034", logos: [["lg", 34]] } },
  { slug: "android-tv", kategorie: "fernseher", nav: "android", plate: { bg: "#232F3E", logos: [["android", 30, "#3DDC84"], ["amazonfiretv", 30]] } },
  { slug: "apple-tv", kategorie: "fernseher", nav: "apple", plate: { bg: "#000", logos: [["appletv", 32]] } },
  { slug: "iphone-ipad", kategorie: "handy", nav: "apple", plate: { bg: "#E8E8ED", light: true, logos: [["apple", 40]] } },
  { slug: "android", kategorie: "handy", nav: "android", plate: { bg: "#3DDC84", light: true, logos: [["android", 36, "#073042"]] } },
  { slug: "playstation", kategorie: "konsole", nav: "playstation", plate: { bg: "#0070D1", logos: [["playstation", 40]] } },
  { slug: "rechner", kategorie: "rechner", nav: "windows", plate: { bg: "#0078D4", logos: [["windows", 30], ["googlechrome", 30], ["macos", 16]] } },
  { slug: "plezy", kategorie: "apps", nav: "plezy", plate: { bg: "#1E1A19", logos: [["plezy", 40, "#FF7E57"]] } },
  { slug: "infuse", kategorie: "apps", nav: "infuse", plate: { bg: "#FF8000", logos: [["infuse", 40]] } },
  { slug: "privatsphaere", kategorie: "konto", nav: "shield" },
];
