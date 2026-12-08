import type { GeraetText } from "@/lib/geraete";

/** Titel, Kurzsatz und Suchwörter der Geräte (Struktur: src/lib/geraete.ts, Text: anleitungen/<slug>.mdx). */
export const geraete: Record<string, GeraetText> = {
  "samsung": { titel: "Samsung", kurz: "Tizen-Fernseher", such: "tizen smart tv fernseher tv" },
  "lg": { titel: "LG", kurz: "webOS-Fernseher", such: "webos smart tv fernseher tv" },
  "android-tv": { titel: "Android TV und Fire TV", kurz: "Google TV, Fire TV Stick", such: "fernseher tv googletv google tv firetv fire stick firestick amazon chromecast nvidia shield xiaomi mi box streaming box" },
  "apple-tv": { titel: "Apple TV", kurz: "tvOS", such: "tvos fernseher tv apple box" },
  "iphone-ipad": { titel: "iPhone und iPad", kurz: "iOS und iPadOS", such: "ios ipados apple handy tablet smartphone" },
  "android": { titel: "Android", kurz: "Handy und Tablet", such: "handy tablet smartphone google play" },
  "playstation": { titel: "PlayStation", kurz: "PS4 und PS5", such: "ps4 ps5 sony konsole spielekonsole" },
  "rechner": { titel: "Rechner und Browser", kurz: "Windows, Mac, Browser", such: "pc laptop computer windows mac macos browser chrome firefox edge safari web" },
  "plezy": { titel: "Plezy", kurz: "Alternative zur Plex-App", such: "alternative app" },
  "infuse": { titel: "Infuse", kurz: "Für Apple-Geräte", such: "alternative app apple" },
  "privatsphaere": { titel: "Privatsphäre in Plex", kurz: "Wer sieht, was du schaust", such: "datenschutz privat sichtbar freunde aktivität discover together watch history" },
};
