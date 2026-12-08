import type { Plate } from "./geraete";
import type { Marke } from "./typen";

/** Markenfläche und passende Anleitung je erkanntem Gerät in „Deine Geräte“. */
export const MARKEN: Record<Marke, { plate: Plate; anleitung?: string }> = {
  chrome: { plate: { bg: "#fff", light: true, logos: [["googlechrome", 24, "#4285F4"]] }, anleitung: "rechner" },
  edge: { plate: { bg: "#0078D4", logos: [["windows", 20]] }, anleitung: "rechner" },
  firefox: { plate: { bg: "#fff", light: true, logos: [["googlechrome", 24, "#FF7139"]] }, anleitung: "rechner" },
  safari: { plate: { bg: "#E8E8ED", light: true, logos: [["apple", 22]] }, anleitung: "rechner" },
  appletv: { plate: { bg: "#000", logos: [["appletv", 14]] }, anleitung: "apple-tv" },
  ios: { plate: { bg: "#E8E8ED", light: true, logos: [["apple", 22]] }, anleitung: "iphone-ipad" },
  mac: { plate: { bg: "#E8E8ED", light: true, logos: [["apple", 22]] }, anleitung: "rechner" },
  windows: { plate: { bg: "#0078D4", logos: [["windows", 20]] }, anleitung: "rechner" },
  android: { plate: { bg: "#3DDC84", light: true, logos: [["android", 22, "#073042"]] }, anleitung: "android" },
  androidtv: { plate: { bg: "#232F3E", logos: [["android", 22, "#3DDC84"]] }, anleitung: "android-tv" },
  firetv: { plate: { bg: "#232F3E", logos: [["amazonfiretv", 24]] }, anleitung: "android-tv" },
  samsung: { plate: { bg: "#1428A0", logos: [["samsung", 9]] }, anleitung: "samsung" },
  lg: { plate: { bg: "#A50034", logos: [["lg", 16]] }, anleitung: "lg" },
  playstation: { plate: { bg: "#0070D1", logos: [["playstation", 22]] }, anleitung: "playstation" },
  infuse: { plate: { bg: "#FF8000", logos: [["infuse", 24]] }, anleitung: "infuse" },
  plezy: { plate: { bg: "#1E1A19", logos: [["plezy", 24, "#FF7E57"]] }, anleitung: "plezy" },
  unbekannt: { plate: { bg: "var(--raise)", logos: [["plex", 10]] } },
};
