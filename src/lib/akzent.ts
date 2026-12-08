/** Relative Luminanz nach WCAG; `hex` ist `#rrggbb` (src/server/instanz.ts) */
function luminanz(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Textfarbe auf einer Akzentfläche (`--on-accent`): dunkel oder weiß, je nachdem, womit der Kontrast größer ist.
 * Bei 0,179 sind Kontrast zu Schwarz und zu Weiß gleich.
 */
export function aufAkzent(hex: string): "#111" | "#fff" {
  return luminanz(hex) > 0.179 ? "#111" : "#fff";
}

/** Kontrastverhältnis zweier Farben nach WCAG, 1 bis 21 */
export function kontrast(a: string, b: string): number {
  const [hell, dunkel] = [luminanz(a), luminanz(b)].sort((x, y) => y - x);
  return (hell + 0.05) / (dunkel + 0.05);
}

/** Der dunkle Grund (`--bg` in globals.css); der Akzent steht in Fortschritt, Balken und Rändern auf ihm */
export const GRUND = "#121212";
/** Darunter ist der Akzent auf dem Grund schwer zu erkennen (WCAG 1.4.11, Bedienelemente und Grafiken) */
export const MIN_KONTRAST = 3;

/** Kontrast des Akzents zum dunklen Grund */
export const akzentKontrast = (hex: string) => kontrast(hex, GRUND);

/** `#rrggbb` in Klein, aus `#rgb`, `rrggbb` und `rgb` mit Leerraum drumherum; sonst `null` */
export function normalisiereHex(eingabe: string): string | null {
  const s = eingabe.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((c) => c + c).join("")}`;
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : null;
}

/** Das Plex-Gelb: `--accent` in globals.css (ein Test hält beide gleich) und die Standardfarbe, wenn kein Akzent gilt */
export const PLEX_GELB = "#e5a00d";

/**
 * Welche Akzentfarbe die Seite gerade zeigen soll, solange die Einstellungen offen sind: die im Feld (`text`), leer = Standardfarbe (`null`).
 * Ist der Text keine Farbe, bleibt die zuletzt bekannte des Servers (`basis`, ebenfalls als Feldtext).
 */
export function vorschauAkzent(text: string, basis: string): string | null {
  if (text.trim() === "") return null;
  return normalisiereHex(text) ?? normalisiereHex(basis);
}
