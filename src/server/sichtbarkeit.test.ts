import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEIN_FILTER, parseFilter, type InhaltsFilter } from "@/lib/inhaltsfilter";
import type { Meta } from "./plex";

vi.mock("server-only", () => ({}));

const libs = [
  { id: 1, name: "Filme", typ: "movie" as const },
  { id: 2, name: "Serien", typ: "show" as const },
  { id: 3, name: "Musik", typ: "artist" as const },
];
const abfragen: string[] = [];
let ausfall = false;
/** Label → ratingKey → Sammlungen */
const labels: Record<string, Record<string, string[]>> = {
  "1:4k": { "10": ["remux movies", "marvel"], "11": ["marvel"] },
  "1:4kremux": { "11": ["marvel"], "12": [] },
  "2:4k": { "30": [] },
  "3:x": { "51": [] },
};

vi.mock("./plex", () => ({
  sektionen: async () => ({ ok: true, data: libs, stand: "x" }),
  titelMitLabel: async (lib: { id: number }, label: string) => {
    abfragen.push(`${lib.id}:${label}`);
    return ausfall ? { ok: false, fehler: "Plex nicht erreichbar" } : { ok: true, data: labels[`${lib.id}:${label}`] ?? {}, stand: "x" };
  },
}));

const { metaVerborgen, sammlungRest, sammlungVerborgen, sichtVon, verborgenIn } = await import("./sichtbarkeit");

const filter = (movie: string, show = ""): InhaltsFilter => ({ ...KEIN_FILTER, movie: parseFilter(movie), show: parseFilter(show) });
const meta = (o: Partial<Meta>): Meta => ({ bibliothek: 1, typ: "movie", titelKey: "10", anzahl: null, titel: "T", jahr: null, summary: null, thumb: null, art: null, bewertungen: [], ...o });

beforeEach(() => {
  abfragen.length = 0;
  ausfall = false;
});

describe("verborgenIn", () => {
  it("ohne Filter keine Abfrage an Plex", async () => {
    const v = await verborgenIn(libs[0], KEIN_FILTER.movie);
    expect(v.titel.size).toBe(0);
    expect(abfragen).toEqual([]);
  });
  it("vereint die Titel aller ausgeschlossenen Labels, eine Abfrage je Label", async () => {
    const v = await verborgenIn(libs[0], parseFilter("label!=4K,4KRemux"));
    expect([...v.titel].sort()).toEqual(["10", "11", "12"]);
    expect(abfragen.sort()).toEqual(["1:4k", "1:4kremux"]);
  });
  it("Sammlungen: Titel mit zwei Labels zählen einmal", async () => {
    const v = await verborgenIn(libs[0], parseFilter("label!=4K,4KRemux"));
    expect(v.sammlungen.get("marvel")).toBe(2);
    expect(v.sammlungen.get("remux movies")).toBe(1);
  });
  it("nicht auswertbarer Filter: gesperrt, ohne Abfrage", async () => {
    const v = await verborgenIn(libs[0], parseFilter("contentRating=G"));
    expect(v.gesperrt).toBe(true);
    expect(abfragen).toEqual([]);
  });
  it("Plex-Fehler wirft (fail closed)", async () => {
    ausfall = true;
    await expect(verborgenIn(libs[0], parseFilter("label!=4K"))).rejects.toThrow("Plex nicht erreichbar");
  });
});

describe("Sammlungen", () => {
  it("verborgen nur, wenn kein Eintrag bleibt; sonst bleibt die Anzahl der übrigen", async () => {
    const v = await verborgenIn(libs[0], parseFilter("label!=4K"));
    expect(sammlungVerborgen(v, "Remux Movies", 1)).toBe(true);
    expect(sammlungVerborgen(v, "Marvel", 5)).toBe(false);
    expect(sammlungRest(v, "Marvel", 5)).toBe(3);
    expect(sammlungVerborgen(v, "Marvel", 2)).toBe(true);
    expect(sammlungVerborgen(v, "Nie betroffen", 3)).toBe(false);
    expect(sammlungVerborgen(v, "Marvel", null)).toBe(true);
  });
  it("gesperrt: jede Sammlung verborgen", async () => {
    expect(sammlungVerborgen(await verborgenIn(libs[0], parseFilter("label!=")), "X", 3)).toBe(true);
  });
});

describe("sichtVon", () => {
  it("ohne Filter ist alles sichtbar und Plex wird nicht gefragt", async () => {
    const s = await sichtVon({ libs: [1, 2], filter: KEIN_FILTER });
    expect(s.aktiv).toBe(false);
    expect(s.titel("movie", 10)).toBe(true);
    expect(abfragen).toEqual([]);
  });
  it("verbirgt Filme mit Label, lässt andere und Serien (anderer Filter) stehen", async () => {
    const s = await sichtVon({ libs: [1, 2], filter: filter("label!=4K") });
    expect(s.titel("movie", 10)).toBe(false);
    expect(s.titel("movie", "10")).toBe(false);
    expect(s.titel("movie", 99)).toBe(true);
    expect(s.titel("show", 30)).toBe(true);
    expect(s.inBibliothek(1, 10)).toBe(false);
    expect(s.inBibliothek(1, 99)).toBe(true);
  });
  it("Serien-Filter wirkt nur auf Serien", async () => {
    const s = await sichtVon({ libs: [1, 2], filter: filter("", "label!=4K") });
    expect(s.inBibliothek(2, 30)).toBe(false);
    expect(s.inBibliothek(1, 10)).toBe(true);
  });
  it("Bibliothek unbekannt oder null: bei aktivem Filter nicht sichtbar", async () => {
    const s = await sichtVon({ libs: [1], filter: filter("label!=4K") });
    expect(s.inBibliothek(null, 99)).toBe(false);
    expect(s.inBibliothek(2, 99)).toBe(false);
  });
  it("nicht auswertbarer Filter: alle Filme verborgen", async () => {
    const s = await sichtVon({ libs: [1, 2], filter: filter("contentRating=G") });
    expect(s.titel("movie", 99)).toBe(false);
    expect(s.titel("show", 99)).toBe(true);
  });
  it("Plex-Fehler wirft", async () => {
    ausfall = true;
    await expect(sichtVon({ libs: [1], filter: filter("label!=4K") })).rejects.toThrow();
  });
});

describe("metaVerborgen (Bild-Proxy)", () => {
  it("ohne Filter nie, ohne Abfrage", async () => {
    expect(await metaVerborgen(meta({}), KEIN_FILTER)).toBe(false);
    expect(abfragen).toEqual([]);
  });
  it("Film mit Label verborgen, ohne sichtbar", async () => {
    expect(await metaVerborgen(meta({ titelKey: "10" }), filter("label!=4K"))).toBe(true);
    expect(await metaVerborgen(meta({ titelKey: "99" }), filter("label!=4K"))).toBe(false);
  });
  it("Folge oder Staffel einer verborgenen Serie verborgen (titelKey ist die Serie)", async () => {
    expect(await metaVerborgen(meta({ bibliothek: 2, typ: "episode", titelKey: "30" }), filter("", "label!=4K"))).toBe(true);
  });
  it("Sammlung: verborgen, wenn alle Einträge verborgen sind", async () => {
    expect(await metaVerborgen(meta({ typ: "collection", titel: "Remux Movies", anzahl: 1 }), filter("label!=4K"))).toBe(true);
    expect(await metaVerborgen(meta({ typ: "collection", titel: "Marvel", anzahl: 5 }), filter("label!=4K"))).toBe(false);
  });
  it("Poster einer besonderen Sammlung bleibt mit aktivem Filter verborgen, auch ohne ausgeschlossene Einträge", async () => {
    const sammlung = meta({ typ: "collection", titel: "Nicht in Collection-Tags", anzahl: 10, sammlungFilterUnsicher: true });
    expect(await metaVerborgen(sammlung, filter("label!=4K"))).toBe(true);
    expect(await metaVerborgen(sammlung, KEIN_FILTER)).toBe(false);
  });
  it("Musikbilder: Künstlerfilter für Album und Stück, unbekannte Typen und fehlende Künstler verborgen", async () => {
    const f = { ...KEIN_FILTER, artist: parseFilter("label!=x") };
    for (const typ of ["artist", "album", "track"]) {
      expect(await metaVerborgen(meta({ bibliothek: 3, typ, titelKey: "51" }), f)).toBe(true);
      expect(await metaVerborgen(meta({ bibliothek: 3, typ, titelKey: "52" }), f)).toBe(false);
    }
    expect(await metaVerborgen(meta({ bibliothek: 3, typ: "album", titelKey: "" }), f)).toBe(true);
    expect(await metaVerborgen(meta({ bibliothek: 3, typ: "unbekannt", titelKey: "52" }), f)).toBe(true);
  });
  it("Bibliothek unbekannt: verborgen; Plex-Fehler wirft", async () => {
    expect(await metaVerborgen(meta({ bibliothek: 99 }), filter("label!=4K"))).toBe(true);
    ausfall = true;
    await expect(metaVerborgen(meta({}), filter("label!=4K"))).rejects.toThrow();
  });
});
