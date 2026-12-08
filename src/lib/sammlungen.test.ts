import { describe, expect, it } from "vitest";
import { DE } from "@/i18n/test-sprache";
import { flach, zaehlText, type Roh } from "./sammlungen";

let n = 0;
const r = (titel: string, o: Partial<Roh> = {}): Roh => ({ ratingKey: String(++n), titel, sortTitel: titel, anzahl: 5, typ: "movie", bibliothek: "Filme", ...o });

describe("flach", () => {
  it("eine Liste ohne Gruppen: leere fallen weg, der Rest nach Titel (Zahlen natürlich sortiert)", () => {
    const l = flach([r("Tom Hanks"), r("Top 10"), r("Leer", { anzahl: 0 }), r("Alien / Predator"), r("Top 2")], DE.f);
    expect(l.map((x) => x.titel)).toEqual(["Alien / Predator", "Tom Hanks", "Top 2", "Top 10"]);
  });
  it("das Sortiertitel-Präfix aus Kometa spielt keine Rolle mehr", () => {
    expect(flach([r("B", { sortTitel: "!010_B" }), r("A", { sortTitel: "!999_A" })], DE.f).map((x) => x.titel)).toEqual(["A", "B"]);
  });
  it("verändert die Eingabe nicht", () => {
    const eingabe = [r("B"), r("A")];
    flach(eingabe, DE.f);
    expect(eingabe.map((x) => x.titel)).toEqual(["B", "A"]);
  });
});

describe("flach mit angepinnten Sammlungen (oben)", () => {
  const titel = (liste: Roh[]) => liste.map((x) => x.titel);
  it("angepinnte stehen in der Reihenfolge von `oben` vorn, danach alphabetisch", () => {
    const l = flach([r("Alpha"), r("Zebra"), r("Mitte"), r("Beta")], DE.f, ["Zebra", "Mitte"]);
    expect(titel(l)).toEqual(["Zebra", "Mitte", "Alpha", "Beta"]);
  });
  it("Titelvergleich ohne Groß-/Kleinschreibung und ohne Randleerzeichen", () => {
    expect(titel(flach([r("alpha"), r("ZEBRA")], DE.f, ["  Zebra "]))).toEqual(["ZEBRA", "alpha"]);
  });
  it("derselbe Titel in zwei Sammlungen: beide vorn, untereinander alphabetisch stabil; ein Titel zweimal in `oben` zählt einmal (der erste Platz)", () => {
    const l = flach([r("B"), r("Pin", { bibliothek: "x" }), r("A"), r("pin", { bibliothek: "y" })], DE.f, ["B", "pin", "PIN"]);
    expect(titel(l)).toEqual(["B", "Pin", "pin", "A"]);
  });
  it("leere angepinnte Sammlungen fallen wie alle leeren weg; unbekannte Titel in `oben` stören nicht", () => {
    expect(titel(flach([r("Leer", { anzahl: 0 }), r("A")], DE.f, ["Leer", "Gibt es nicht"]))).toEqual(["A"]);
  });
  it("ohne `oben` bleibt es bei der alphabetischen Liste", () => {
    expect(titel(flach([r("B"), r("A")], DE.f, []))).toEqual(["A", "B"]);
  });
});

describe("Texte", () => {
  it("Zähltext", () => {
    expect(zaehlText(1, "movie", DE.t)).toBe("1 Film");
    expect(zaehlText(2912, "movie", DE.t)).toBe("2.912 Filme");
    expect(zaehlText(1, "show", DE.t)).toBe("1 Serie");
    expect(zaehlText(250, "episode", DE.t)).toBe("250 Folgen");
  });
});
