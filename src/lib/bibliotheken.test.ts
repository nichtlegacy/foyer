import { describe, expect, it } from "vitest";
import { fuehreZusammen, hatMerkmal, sichtbareVon, zugangVon, zugangWoerter, type BibliothekYaml, type Sektion } from "./bibliotheken";
import { passt } from "./zugang";

const plex: Sektion[] = [
  { id: 7, name: "Zeichentrick", typ: "show" },
  { id: 3, name: "Filme", typ: "movie" },
  { id: 9, name: "Filme UHD", typ: "movie" },
  { id: 4, name: "Clips", typ: "movie" },
  { id: 8, name: "Musik", typ: "artist" },
  { id: 5, name: "Serien", typ: "show" },
];
const y = (name: string, o: Partial<BibliothekYaml> = {}): BibliothekYaml => ({ name, standard: false, merkmale: [], ausblenden: false, ...o });

describe("fuehreZusammen", () => {
  it("Standards ohne YAML: nach Art, Karussell für Filme und Serien, nicht Standard, keine Merkmale, nichts ausgeblendet", () => {
    const { liste, unbekannt } = fuehreZusammen(plex, []);
    expect(unbekannt).toEqual([]);
    expect(liste.map((b) => b.id)).toEqual([7, 3, 9, 4, 8, 5]); // Plex-Reihenfolge
    expect(liste.map((b) => [b.karussell, b.standard, b.ausblenden, b.merkmale.length])).toEqual([
      [true, false, false, 0],
      [true, false, false, 0],
      [true, false, false, 0],
      [true, false, false, 0],
      [false, false, false, 0], // Musik nie im Karussell
      [true, false, false, 0],
    ]);
    expect(liste[0]).toEqual({ id: 7, name: "Zeichentrick", typ: "show", standard: false, karussell: true, zuletzt: true, ausblenden: false, merkmale: [] });
  });

  it("ordnet über den exakten Plex-Titel zu und übernimmt die Angaben", () => {
    const { liste } = fuehreZusammen(plex, [y("Filme UHD", { kurz: "k", text: "t", bis: 2160, qualitaet: "q", merkmale: ["4k"], karussell: false }), y("Filme", { standard: true })]);
    const uhd = liste.find((b) => b.id === 9)!;
    expect(uhd).toMatchObject({ kurz: "k", text: "t", bis: 2160, qualitaet: "q", merkmale: ["4k"], karussell: false, standard: false });
    expect(liste.find((b) => b.id === 3)!.standard).toBe(true);
    // Groß-/Kleinschreibung und Teiltreffer ordnen nicht zu
    expect(fuehreZusammen(plex, [y("filme", { standard: true }), y("Film", { standard: true })]).liste.some((b) => b.standard)).toBe(false);
  });

  it("YAML-Reihenfolge zuerst, übrige in Plex-Reihenfolge", () => {
    const { liste } = fuehreZusammen(plex, [y("Serien"), y("Filme")]);
    expect(liste.map((b) => b.id)).toEqual([5, 3, 7, 9, 4, 8]);
  });

  it("YAML-Einträge ohne Plex-Bibliothek werden ignoriert und nur mit Position gemeldet", () => {
    const { liste, unbekannt } = fuehreZusammen(plex, [y("Filme"), y("Gibt es nicht", { standard: true }), y("Serien"), y("Auch nicht")]);
    expect(unbekannt).toEqual([1, 3]);
    expect(liste).toHaveLength(plex.length);
    expect(liste.some((b) => b.standard)).toBe(false);
  });

  it("ausblenden und karussell", () => {
    const { liste } = fuehreZusammen(plex, [y("Clips", { ausblenden: true }), y("Musik", { karussell: true })]);
    expect(liste.find((b) => b.id === 4)!.ausblenden).toBe(true);
    expect(liste.find((b) => b.id === 8)!.karussell).toBe(false);
  });

  it("zuletzt: Standard für Filme und Serien, nie für Musik, unabhängig von karussell", () => {
    const { liste } = fuehreZusammen(plex, [y("Filme UHD", { karussell: false }), y("Zeichentrick", { zuletzt: false }), y("Musik", { zuletzt: true })]);
    const z = (id: number) => liste.find((b) => b.id === id)!;
    expect([z(9).zuletzt, z(9).karussell]).toEqual([true, false]);
    expect([z(7).zuletzt, z(7).karussell]).toEqual([false, true]);
    expect(z(8).zuletzt).toBe(false);
    expect(z(3).zuletzt).toBe(true);
  });
});

describe("Sichtbarkeit: nur Freigegebenes, nie Ausgeblendetes", () => {
  const { liste } = fuehreZusammen(plex, [y("Clips", { ausblenden: true }), y("Filme", { standard: true }), y("Filme UHD", { merkmale: ["4k"] }), y("Zeichentrick", { merkmale: ["anime"] })]);
  it("sichtbareVon", () => {
    expect(sichtbareVon(liste, [3, 4, 99]).map((b) => b.id)).toEqual([3]);
    expect(sichtbareVon(liste, [])).toEqual([]);
  });
  it("Zugang: Merkmale, Standard und Namen nur der freigegebenen, sichtbaren Bibliotheken", () => {
    expect(zugangVon(liste, [3, 4])).toEqual({ merkmale: [], standard: true, namen: ["Filme"] });
    const z = zugangVon(liste, [9, 7, 4]);
    expect(z).toEqual({ merkmale: ["4k", "anime"], standard: false, namen: ["Filme UHD", "Zeichentrick"] });
    expect(zugangWoerter(z)).toBe("filme uhd zeichentrick 4k anime");
    expect(zugangWoerter(undefined)).toBe("");
  });
  it("hatMerkmal und passt", () => {
    const z = zugangVon(liste, [3, 9]);
    expect(hatMerkmal(undefined, "4k")).toBe(false);
    expect(hatMerkmal(z, "4k")).toBe(true);
    expect(hatMerkmal(z, "anime")).toBe(false);
    expect(hatMerkmal(z, ["anime", "4k"])).toBe(true);
    expect(passt(z, { merkmal: "anime" })).toBe(false);
    expect(passt(z, { merkmal: ["anime", "4k"] })).toBe(true);
    expect(passt(z, { standard: true })).toBe(true);
    expect(passt(zugangVon(liste, [9]), { standard: true })).toBe(false);
    expect(passt(z, {})).toBe(false);
    expect(passt(undefined, { merkmal: "4k", standard: true })).toBe(false);
  });
});
