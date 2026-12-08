import type { BrandId } from "./brands";

/**
 * Die App, die zu einer Anleitung gehört, mit Links in die Stores (Onboarding: Karte im Installationsschritt).
 * Nur Links, die geprüft sind. Samsung, LG und PlayStation haben keinen öffentlichen Store-Link: dort steht, wo man die App findet (`apps.je.<slug>.wo` im Wörterbuch).
 * Texte je Sprache (wo man die App findet, Bildbeschreibungen, Quellen) stehen im Wörterbuch unter `apps`, hier nur Namen von Marken und Links.
 * Bilder: public/marken/ (Symbole aus dem App Store, Rechte bei den Herstellern), public/anleitungen/<slug>/ (Bilder aus dem App Store).
 */
export interface Store {
  /** Markenname des Stores; fehlt er, steht `schluessel` für einen Text aus dem Wörterbuch (apps.stores) */
  name?: string;
  schluessel?: "downloadseite";
  href: string;
}

export interface AppInfo {
  name: string;
  von: string;
  /** Symbol der App: eine Bilddatei oder ein Markenzeichen auf Fläche */
  symbol: { src: string } | { brand: BrandId; bg: string; color?: string };
  /** Id des Schritts in der MDX-Datei, neben dem die Karte steht */
  schritt: string;
  stores: Store[];
  /** Bilder aus dem App Store, klein unter der Karte (Beschreibung und Quelle im Wörterbuch, je Bild in dieser Reihenfolge) */
  bilder?: { src: string }[];
}

const PLEX = { src: "/marken/plex-app.webp" } as const;
const PLEX_VON = "Plex, Inc.";

export const APPS: Record<string, AppInfo> = {
  samsung: { name: "Plex", von: PLEX_VON, symbol: PLEX, schritt: "app", stores: [] },
  lg: { name: "Plex", von: PLEX_VON, symbol: PLEX, schritt: "app", stores: [] },
  "android-tv": {
    name: "Plex",
    von: PLEX_VON,
    symbol: PLEX,
    schritt: "app",
    stores: [
      { name: "Google Play", href: "https://play.google.com/store/apps/details?id=com.plexapp.android" },
      { name: "Amazon Appstore (Fire TV)", href: "https://www.amazon.de/Plex-Inc/dp/B004Y1WCDE" },
    ],
  },
  "apple-tv": { name: "Plex", von: PLEX_VON, symbol: PLEX, schritt: "app", stores: [{ name: "App Store", href: "https://apps.apple.com/app/plex-watch-live-tv-and-movies/id383457673" }] },
  "iphone-ipad": { name: "Plex", von: PLEX_VON, symbol: PLEX, schritt: "app", stores: [{ name: "App Store", href: "https://apps.apple.com/app/plex-watch-live-tv-and-movies/id383457673" }] },
  android: { name: "Plex", von: PLEX_VON, symbol: PLEX, schritt: "app", stores: [{ name: "Google Play", href: "https://play.google.com/store/apps/details?id=com.plexapp.android" }] },
  playstation: { name: "Plex", von: PLEX_VON, symbol: PLEX, schritt: "app", stores: [] },
  rechner: {
    name: "Plex",
    von: PLEX_VON,
    symbol: PLEX,
    schritt: "app",
    stores: [{ schluessel: "downloadseite", href: "https://www.plex.tv/media-server-downloads/#plex-app" }],
  },
  plezy: {
    name: "Plezy",
    von: "edde746, Open Source",
    symbol: { brand: "plezy", bg: "#1E1A19", color: "#FF7E57" },
    schritt: "app",
    stores: [
      { name: "Google Play", href: "https://play.google.com/store/apps/details?id=com.edde746.plezy" },
      { name: "App Store", href: "https://apps.apple.com/app/apple-store/id6754315964" },
      { name: "Microsoft Store", href: "https://apps.microsoft.com/detail/9n5r1s1t68h7" },
      { name: "plezy.app", href: "https://plezy.app" },
    ],
  },
  infuse: {
    name: "Infuse",
    von: "Firecore, LLC",
    symbol: { src: "/marken/infuse-app.webp" },
    schritt: "app",
    stores: [{ name: "App Store", href: "https://apps.apple.com/app/infuse-video-player/id1136220934" }],
  },
};
