import { describe, expect, it } from "vitest";
import { filtere, loesePin, normalisiere, setzeZustand, verschiebe, zielIndex, zustandVon, type Auswahl, type Filter } from "./formular";

describe("verschiebe", () => {
  it("bewegt einen Eintrag und lässt die Eingabe unberührt", () => {
    const l = ["a", "b", "c", "d"];
    expect(verschiebe(l, 0, 1)).toEqual(["b", "a", "c", "d"]);
    expect(verschiebe(l, 3, 2)).toEqual(["a", "b", "d", "c"]);
    expect(verschiebe(l, 1, 3)).toEqual(["a", "c", "d", "b"]);
    expect(l).toEqual(["a", "b", "c", "d"]);
  });
  it("begrenzt das Ziel auf die Liste und ignoriert ungültige Quellen", () => {
    expect(verschiebe(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(verschiebe(["a", "b"], 1, 9)).toEqual(["a", "b"]);
    expect(verschiebe(["a", "b"], 5, 0)).toEqual(["a", "b"]);
    expect(verschiebe([], 0, 0)).toEqual([]);
  });
});

describe("zielIndex", () => {
  it("nimmt die Zeile, in der die Mitte der gezogenen Zeile liegt", () => {
    const enden = [40, 80, 120];
    expect(zielIndex(enden, -50)).toBe(0);
    expect(zielIndex(enden, 40)).toBe(0);
    expect(zielIndex(enden, 41)).toBe(1);
    expect(zielIndex(enden, 100)).toBe(2);
    expect(zielIndex(enden, 900)).toBe(2);
    expect(zielIndex([], 5)).toBe(0);
  });
});

const zeilen = [
  { id: "Café Royal", gruppen: ["Filme"] },
  { id: "Größte Hits", gruppen: ["Filme", "Serien"] },
  { id: "Zeichentrick", gruppen: ["Anime"] },
  { id: "Krimi", gruppen: ["Serien"] },
];
const leer: Auswahl = { ausblenden: [], oben: [] };
const alle: Filter = { suche: "", gruppe: null, zustand: null };
const ids = (r: { id: string }[]) => r.map((z) => z.id);

describe("normalisiere", () => {
  it("gleicht Groß/Klein, Akzente und ß an", () => {
    expect(normalisiere("Café GRÖSSTE")).toBe("cafe grosste");
    expect(normalisiere("Größte")).toBe(normalisiere("GROSSTE"));
  });
});

describe("filtere", () => {
  const f = (a: Auswahl, x: Partial<Filter>) => ids(filtere(zeilen, a, { ...alle, ...x }, (z) => z.id));
  it("ohne Filter alles in gelieferter Reihenfolge", () => expect(f(leer, {})).toEqual(["Café Royal", "Größte Hits", "Zeichentrick", "Krimi"]));
  it("Suche ohne Akzente und Groß/Klein", () => {
    expect(f(leer, { suche: "cafe" })).toEqual(["Café Royal"]);
    expect(f(leer, { suche: " GROSSTE " })).toEqual(["Größte Hits"]);
    expect(f(leer, { suche: "xyz" })).toEqual([]);
  });
  it("Bibliothek und Zustand lassen sich kombinieren", () => {
    const a: Auswahl = { ausblenden: ["Krimi"], oben: ["Größte Hits"] };
    expect(f(a, { gruppe: "Serien" })).toEqual(["Größte Hits", "Krimi"]);
    expect(f(a, { gruppe: "Serien", zustand: "ausgeblendet" })).toEqual(["Krimi"]);
    expect(f(a, { zustand: "oben" })).toEqual(["Größte Hits"]);
    expect(f(a, { zustand: "sichtbar" })).toEqual(["Café Royal", "Zeichentrick"]);
  });
  it("die Auswahl überlebt das Filtern, weil sie an den Titeln hängt", () => {
    const a = setzeZustand(leer, "Krimi", "ausgeblendet", { ausblenden: 5, oben: 5 })!;
    expect(f(a, { suche: "cafe" })).toEqual(["Café Royal"]);
    expect(a.ausblenden).toEqual(["Krimi"]);
    expect(f(a, { suche: "" })).toContain("Krimi");
  });
});

describe("setzeZustand", () => {
  const max = { ausblenden: 2, oben: 2 };
  it("Anpinnen hängt hinten an, Ausblenden nimmt den Pin zurück und umgekehrt", () => {
    let a = setzeZustand(leer, "a", "oben", max)!;
    a = setzeZustand(a, "b", "oben", max)!;
    expect(a.oben).toEqual(["a", "b"]);
    a = setzeZustand(a, "a", "ausgeblendet", max)!;
    expect(a).toEqual({ oben: ["b"], ausblenden: ["a"] });
    a = setzeZustand(a, "a", "oben", max)!;
    expect(a).toEqual({ oben: ["b", "a"], ausblenden: [] });
    expect(zustandVon(a, "a")).toBe("oben");
    expect(setzeZustand(a, "a", "sichtbar", max)).toEqual({ oben: ["b"], ausblenden: [] });
  });
  it("Titel in beiden Listen gilt als ausgeblendet; Pin lösen nimmt ihn nur aus der Pin-Liste und zeigt ihn nicht", () => {
    const a: Auswahl = { ausblenden: ["x"], oben: ["x", "p"] };
    expect(zustandVon(a, "x")).toBe("ausgeblendet");
    expect(filtere([{ id: "x" }, { id: "p" }], a, { suche: "", gruppe: null, zustand: "ausgeblendet" }, (z) => z.id).map((z) => z.id)).toEqual(["x"]);
    expect(filtere([{ id: "x" }, { id: "p" }], a, { suche: "", gruppe: null, zustand: "oben" }, (z) => z.id).map((z) => z.id)).toEqual(["p"]);
    expect(loesePin(a, "x")).toEqual({ ausblenden: ["x"], oben: ["p"] });
    expect(loesePin(a, "p")).toEqual({ ausblenden: ["x"], oben: ["x"] });
  });
  it("gleicher Zustand ändert nichts, die Grenze verhindert Zuwachs", () => {
    const a: Auswahl = { ausblenden: ["x", "y"], oben: ["p", "q"] };
    expect(setzeZustand(a, "x", "ausgeblendet", max)).toBe(a);
    expect(setzeZustand(a, "z", "ausgeblendet", max)).toBeNull();
    expect(setzeZustand(a, "z", "oben", max)).toBeNull();
    // ein Wechsel zwischen den Listen zählt gegen die Zielliste
    expect(setzeZustand(a, "x", "oben", max)).toBeNull();
    expect(setzeZustand(a, "x", "sichtbar", max)).toEqual({ ausblenden: ["y"], oben: ["p", "q"] });
  });
});
