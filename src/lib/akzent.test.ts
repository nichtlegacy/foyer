import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { akzentKontrast, aufAkzent, kontrast, MIN_KONTRAST, normalisiereHex, PLEX_GELB, vorschauAkzent } from "./akzent";

describe("aufAkzent", () => {
  it("helle Flächen bekommen dunklen, dunkle weißen Text", () => {
    expect(aufAkzent("#e5a00d")).toBe("#111");
    expect(aufAkzent("#ffffff")).toBe("#111");
    expect(aufAkzent("#1e3a8a")).toBe("#fff");
    expect(aufAkzent("#000000")).toBe("#fff");
  });
});

describe("kontrast", () => {
  it("Grenzfälle nach WCAG: Schwarz auf Weiß 21, gleiche Farbe 1, Reihenfolge egal", () => {
    expect(kontrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(kontrast("#336699", "#336699")).toBe(1);
    expect(kontrast("#ffffff", "#e5a00d")).toBeCloseTo(kontrast("#e5a00d", "#ffffff"), 10);
  });
  it("Plex-Gelb ist auf dem dunklen Grund gut lesbar, ein dunkles Blau nicht", () => {
    expect(akzentKontrast("#e5a00d")).toBeGreaterThan(MIN_KONTRAST);
    expect(akzentKontrast("#1e3a8a")).toBeLessThan(MIN_KONTRAST);
    expect(akzentKontrast("#121212")).toBe(1);
  });
});

describe("normalisiereHex", () => {
  it("nimmt #rrggbb, rrggbb und #rgb in beliebiger Schreibweise und gibt #rrggbb in Klein zurück", () => {
    expect(normalisiereHex("#E5A00D")).toBe("#e5a00d");
    expect(normalisiereHex(" e5a00d ")).toBe("#e5a00d");
    expect(normalisiereHex("#fa0")).toBe("#ffaa00");
  });
  it("lehnt alles andere ab", () => {
    for (const s of ["", "#", "#12345", "#1234567", "#gggggg", "rgb(1,2,3)", "#e5a00d;"]) expect(normalisiereHex(s), s).toBeNull();
  });
});

describe("vorschauAkzent", () => {
  it("zeigt die Farbe im Feld, leer die Standardfarbe, Ungültiges behält den bekannten Stand", () => {
    expect(vorschauAkzent("#3A86FF", "")).toBe("#3a86ff");
    expect(vorschauAkzent("", "#3a86ff")).toBeNull();
    expect(vorschauAkzent("#12", "#3a86ff")).toBe("#3a86ff");
    expect(vorschauAkzent("#12", "")).toBeNull();
  });
});

describe("PLEX_GELB", () => {
  it("ist der Wert von --accent in globals.css (eine Quelle, zwei Orte)", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain(`--accent:${PLEX_GELB};`);
  });
});
