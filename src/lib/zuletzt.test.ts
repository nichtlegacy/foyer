import { describe, expect, it } from "vitest";
import { fuehreZusammen, type BibliothekYaml, type Sektion } from "./bibliotheken";
import { mische, reihenplan } from "./zuletzt";

const plex: Sektion[] = [
  { id: 1, name: "Filme", typ: "movie" },
  { id: 2, name: "Serien", typ: "show" },
  { id: 5, name: "Filme - 4K", typ: "movie" },
  { id: 4, name: "Musik", typ: "artist" },
  { id: 8, name: "Clips", typ: "movie" },
  { id: 9, name: "Anime", typ: "show" },
];
const y = (name: string, o: Partial<BibliothekYaml> = {}): BibliothekYaml => ({ name, standard: false, merkmale: [], ausblenden: false, ...o });
const infos = (yaml: BibliothekYaml[] = []) => fuehreZusammen(plex, yaml).liste;
const ALLE = plex.map((s) => s.id);
const namen = (p: ReturnType<typeof reihenplan>) => p.map((r) => r.name ?? r.art);

describe("reihenplan", () => {
  it("bibliotheken: je Film- und Serienbibliothek eine Reihe in Listenreihenfolge, Musik nie", () => {
    const p = reihenplan("bibliotheken", infos(), ALLE);
    expect(p.map((r) => [r.art, r.name, r.libs.map((l) => l.id)])).toEqual([
      ["movie", "Filme", [1]],
      ["show", "Serien", [2]],
      ["movie", "Filme - 4K", [5]],
      ["movie", "Clips", [8]],
      ["show", "Anime", [9]],
    ]);
  });
  it("bibliotheken: die YAML-Reihenfolge gilt auch hier", () => {
    expect(namen(reihenplan("bibliotheken", infos([y("Anime"), y("Filme - 4K")]), ALLE))).toEqual(["Anime", "Filme - 4K", "Filme", "Serien", "Clips"]);
  });
  it("ausgeblendete und nicht freigegebene Bibliotheken erscheinen nie, auch nicht als Name", () => {
    const i = infos([y("Clips", { ausblenden: true })]);
    expect(namen(reihenplan("bibliotheken", i, [1, 2, 5, 8]))).toEqual(["Filme", "Serien", "Filme - 4K"]);
    expect(reihenplan("bibliotheken", i, [])).toEqual([]);
    expect(reihenplan("gemischt", i, [8]).length).toBe(0);
  });
  it("zuletzt: false nimmt eine Bibliothek heraus, unabhängig vom Karussell; Musik bleibt auch mit zuletzt: true draußen", () => {
    const i = infos([y("Anime", { zuletzt: false }), y("Filme - 4K", { karussell: false }), y("Musik", { zuletzt: true })]);
    expect(namen(reihenplan("bibliotheken", i, ALLE))).not.toContain("Anime");
    expect(namen(reihenplan("bibliotheken", i, ALLE))).toContain("Filme - 4K");
    expect(namen(reihenplan("bibliotheken", i, ALLE))).not.toContain("Musik");
  });
  it("gemischt: Filme vor Serien, alle gewählten Bibliotheken je Art, keine Namen", () => {
    const p = reihenplan("gemischt", infos([y("Anime", { zuletzt: false })]), ALLE);
    expect(p.map((r) => [r.art, r.name, r.libs.map((l) => l.id)])).toEqual([
      ["movie", null, [1, 5, 8]],
      ["show", null, [2]],
    ]);
  });
  it("gemischt: ohne Filmbibliothek nur die Serienreihe", () => {
    expect(reihenplan("gemischt", infos(), [2, 9]).map((r) => r.art)).toEqual(["show"]);
  });
});

describe("mische", () => {
  const n = (ratingKey: string, addedAt: number, guid?: string) => ({ ratingKey, addedAt, guid });
  it("streng nach Datum, neueste zuerst, höchstens max", () => {
    expect(mische([[n("a", 10), n("b", 30)], [n("c", 20)]], 2).map((x) => x.ratingKey)).toEqual(["b", "c"]);
  });
  it("derselbe Titel (gleiche GUID) in mehreren Bibliotheken nur einmal, der neueste Eintrag gewinnt", () => {
    const r = mische([[n("film", 10, "plex://movie/1"), n("x", 5, "plex://movie/2")], [n("film4k", 20, "plex://movie/1")]], 10);
    expect(r.map((x) => x.ratingKey)).toEqual(["film4k", "x"]);
  });
  it("Gleichstand: der Eintrag der früheren Bibliothek bleibt", () => {
    expect(mische([[n("a", 10, "g")], [n("b", 10, "g")]], 10).map((x) => x.ratingKey)).toEqual(["a"]);
  });
  it("ohne GUID wird nie zusammengelegt (Rating-Keys unterscheiden sich)", () => {
    expect(mische([[n("a", 10)], [n("b", 9)]], 10)).toHaveLength(2);
  });
  it("max schneidet erst nach dem Entdoppeln", () => {
    const r = mische([[n("a", 30, "g"), n("b", 20, "h")], [n("c", 25, "g"), n("d", 10, "i")]], 2);
    expect(r.map((x) => x.ratingKey)).toEqual(["a", "b"]);
  });
  it("eine Bibliothek allein bleibt unverändert sortiert", () => {
    expect(mische([[n("a", 3), n("b", 2), n("c", 1)]], 20).map((x) => x.ratingKey)).toEqual(["a", "b", "c"]);
  });
});
