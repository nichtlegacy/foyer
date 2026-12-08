import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEIN_FILTER, parseFilter, type InhaltsFilter } from "@/lib/inhaltsfilter";
import type { Session } from "./session";

/**
 * Inhaltsfilter in der Fassade (daten.ts): Was Plex einer Person wegen `label!=4K` verbirgt, steht in Karussell, Regalen,
 * „Gerade beliebt“ und Sammlungen nirgends. Plex und Tautulli sind gemockt, die Filterlogik ist die echte.
 */
const lib = { id: 1, name: "Filme", typ: "movie" as const };
const ausgeblendet = { id: 2, name: "Clips", typ: "movie" as const };
const serien = [{ id: 3, name: "Serien", typ: "show" as const }, { id: 4, name: "Doku", typ: "show" as const }];
const musik = { id: 5, name: "Musik", typ: "artist" as const };
const film4k = { id: 6, name: "Filme - 4K", typ: "movie" as const };
let zuletztYaml = "";
let ausfall = false;
let neuBeschriftet = false;
const stand = "2026-11-08T00:00:00.000Z";
const titel = [10, 12, 20].map((k) => ({ titel: `Film ${k}`, ratingKey: k, bibliothek: k === 20 ? 2 : 1, personen: 3, plays: 5, sekunden: 100 }));
const zeit = Math.floor(Date.now() / 1000);
const folgen = [21, 22, 31, 32, 33].map((ratingKey) => ({
  start: zeit - ratingKey, sekunden: 300, art: "episode", ratingKey,
  serieKey: ratingKey < 30 ? 23 : 34, titel: `Folge ${ratingKey}`, serie: ratingKey < 30 ? "Sichtbare Serie" : "Ausgeblendete Serie",
}));

vi.mock("./instanz", async (orig) => {
  const mod = await orig<typeof import("./instanz")>();
  return { ...mod, instanz: () => mod.parseInstanz(`${zuletztYaml}\nbibliotheken: [{ name: Clips, ausblenden: true }, { name: Doku, ausblenden: true }]`) };
});
vi.mock("./statistik", { spy: true });
vi.mock("./plex", () => ({
  sektionen: async () => ({ ok: true, data: [lib, ausgeblendet, ...serien, musik, film4k], stand }),
  machineId: async () => "srv",
  meta: async (key: string) => ({ bibliothek: ({ "20": 2, "23": 3, "34": 4 } as Record<string, number>)[key] ?? 1, bewertungen: [], summary: null }),
  // Film 10 und 11 tragen das Label 4K; Film 10 liegt in der Sammlung „Nur4K“ (1 von 1), Film 11 in „Gemischt“ (1 von 3)
  titelMitLabel: async (l: { id: number }, label: string) =>
    ausfall ? { ok: false, fehler: "Plex nicht erreichbar" } : { ok: true, data: l.id === musik.id ? { "51": [] } : label === "4k"
      ? { "10": ["nur4k"], "11": ["gemischt"], ...(neuBeschriftet && { "12": [] }) }
      : {}, stand },
  neuInBibliothek: async (l: { id: number }) => ({
    ok: true,
    stand,
    // Film 60 in „Filme - 4K“ ist derselbe Titel wie Film 12 (gleiche GUID), nur neuer
    data: (l.id === lib.id ? [10, 11, 12] : l.id === film4k.id ? [60, 61] : [23]).map((k) => ({ typ: "movie", ratingKey: String(k), titel: `Film ${k}`, jahr: 2026, dauerMs: 6_000_000, summary: null, addedAt: k === 60 ? 5_000 : 1_000 + k, guid: k === 60 ? "plex://movie/12" : `plex://movie/${k}` })),
  }),
  neuesteTitel: async (l: { id: number }) => ({
    ok: true, stand,
    data: l.id === musik.id
      ? [{ ratingKey: "501", titel: "Ausgeschlossen", titelKey: "51" }, { ratingKey: "502", titel: "Offen", titelKey: "52" }, { ratingKey: "503", titel: "Unbekannt" }]
      : [10, 11, 12, 13].map((k) => ({ ratingKey: String(k), titel: `Film ${k}` })),
  }),
  sammlungenVon: async () => ({
    ok: true,
    stand,
    data: [
      { ratingKey: "100", titel: "Nur4K", sortTitel: "!040_Nur4K", anzahl: 1, typ: "movie", bibliothek: "Filme" },
      { ratingKey: "101", titel: "Gemischt", sortTitel: "!040_Gemischt", anzahl: 3, typ: "movie", bibliothek: "Filme" },
      { ratingKey: "102", titel: "Smart", sortTitel: "", anzahl: 2, typ: "movie", bibliothek: "Filme", filterUnsicher: true },
      { ratingKey: "103", titel: "Mit Label", sortTitel: "", anzahl: 3, typ: "movie", bibliothek: "Filme", filterUnsicher: true },
      { ratingKey: "104", titel: "Folgen", sortTitel: "", anzahl: 4, typ: "episode", bibliothek: "Filme", filterUnsicher: true },
    ],
  }),
  neu7: async () => ({ ok: true, stand, data: {} }),
}));
vi.mock("./tautulli", () => ({
  beliebtRoh: async () => ({ ok: true, stand, data: titel }),
  reiheDerPerson: async () => ({ ok: true, stand, data: { categories: [], series: [] } }),
  eigeneTops: async () => ({ ok: true, stand, data: { serien: [], filme: titel, bibliotheken: [], plattformen: [] } }),
  eigeneWiedergaben: async () => ({ ok: true, stand, data: folgen }),
  spitzeGleichzeitig: async () => ({ ok: true, stand, data: null }),
  bibliothekZahlen: async () => ({ ok: true, stand, data: { 1: { anzahl: 3, kinder: null } } }),
  // Film 10 trägt das Label 4K
  verlauf: async () => ({
    ok: true,
    stand,
    data: [
      [3, 20],
      [2, 10],
      [1, 12],
    ].map(([rowId, k]) => ({ rowId, start: 2_000 + rowId, player: "Apple TV", produkt: "Plex for Apple TV", plattform: "tvOS", titel: `Film ${k}`, vollerTitel: `Film ${k}`, medium: "movie", titelKey: k })),
  }),
  streamDaten: async () => ({ ok: true, stand, data: { videoEntscheidung: "direct play", tonEntscheidung: "direct play", videoCodec: "h264", videoAufloesung: "1080p", streamVideoCodec: "h264", streamVideoAufloesung: "1080p", tonCodec: "aac", tonKanaele: 2, streamTonCodec: "aac", streamTonKanaele: 2 } }),
}));

const { beliebt, deineGeraete, neuHinzugefuegt, regale, sammlungen, statistikDu, zuletztHinzugefuegt } = await import("./daten");
const { cache } = await import("./cache");
const { baueDu } = await import("./statistik");

const filter = (s: string): InhaltsFilter => ({ ...KEIN_FILTER, movie: parseFilter(s) });
const session = (f: InhaltsFilter): Session => ({ plexId: 7, name: "Test", libs: [1], filter: f, admin: false });

beforeEach(() => {
  vi.stubEnv("FOYER_DATA", "");
  ausfall = false;
  neuBeschriftet = false;
  zuletztYaml = "";
  cache.clear();
});

describe("Karussell", () => {
  it("ohne Filter alle Filme, mit Filter ohne die mit Label 4K", async () => {
    expect(((await neuHinzugefuegt(session(KEIN_FILTER))).data ?? []).map((s) => s.ratingKey).sort()).toEqual(["10", "11", "12"]);
    expect(((await neuHinzugefuegt(session(filter("label!=4K")))).data ?? []).map((s) => s.ratingKey)).toEqual(["12"]);
  });
  it("Rohdaten liefern je Filter die passende Auswahl", async () => {
    const f = (await neuHinzugefuegt(session(filter("label!=4K")))).data!.length;
    const o = (await neuHinzugefuegt(session(KEIN_FILTER))).data!.length;
    expect([f, o]).toEqual([1, 3]);
  });
  it("nach erfolgreicher Auswahl entfernt ein Label-Ausfall nur Folien aus der betroffenen Bibliothek", async () => {
    const s = { ...session(filter("label!=4K")), libs: [1, 3] };
    expect((await neuHinzugefuegt(s)).data?.map((t) => t.ratingKey).sort()).toEqual(["12", "23"]);
    ausfall = true;
    const q = await neuHinzugefuegt(s);
    expect(q.ok).toBe(false);
    expect(q.data?.map((t) => t.ratingKey)).toEqual(["23"]);
  });
  it("ein neu gesetztes Ausschlusslabel wirkt bei der nächsten Auswahl mit aktuellem Label-Stand", async () => {
    const s = session(filter("label!=4K"));
    expect((await neuHinzugefuegt(s)).data?.map((t) => t.ratingKey)).toEqual(["12"]);
    neuBeschriftet = true;
    expect((await neuHinzugefuegt(s)).data).toEqual([]);
  });
});

describe("Zuletzt hinzugefügt", () => {
  const reihen = async (s: Session) => ((await zuletztHinzugefuegt(s)).data ?? []).map((r) => [r.name, r.titel.map((t) => t.ratingKey)]);
  it("bibliotheken: eine Reihe je Bibliothek mit ihrem Titel, neueste zuerst", async () => {
    expect(await reihen({ ...session(KEIN_FILTER), libs: [1, 6] })).toEqual([["Filme", ["12", "11", "10"]], ["Filme - 4K", ["60", "61"]]]);
  });
  it("Inhaltsfilter wirkt je Bibliothek; ein anderer Filter teilt den Zwischenspeicher nicht", async () => {
    expect(await reihen(session(filter("label!=4K")))).toEqual([["Filme", ["12"]]]);
    expect(await reihen(session(KEIN_FILTER))).toEqual([["Filme", ["12", "11", "10"]]]);
  });
  it("ausgeblendete und nicht freigegebene Bibliotheken erscheinen nie, auch nicht ihr Name", async () => {
    const r = await reihen({ ...session(KEIN_FILTER), libs: [1, 2, 4, 5] }); // 2 und 4 ausgeblendet, 5 ist Musik
    expect(r.map((x) => x[0])).toEqual(["Filme"]);
    expect(await reihen({ ...session(KEIN_FILTER), libs: [] })).toEqual([]);
  });
  it("nicht auswertbarer Filter oder Label-Ausfall: die Reihe fehlt, nie ungefiltert", async () => {
    ausfall = true;
    expect(await reihen(session(filter("label!=4K")))).toEqual([]);
  });
  it("gemischt: Filme in einer Reihe, derselbe Titel (GUID) nur einmal mit dem neueren Eintrag, Filter vor dem Entdoppeln", async () => {
    zuletztYaml = "zuletzt: { modus: gemischt }";
    expect(await reihen({ ...session(KEIN_FILTER), libs: [1, 6] })).toEqual([["Filme", ["60", "61", "11", "10"]]]);
    expect(await reihen({ ...session(filter("label!=4K")), libs: [1, 6] })).toEqual([["Filme", ["60", "61"]]]);
  });
});

describe("Regale", () => {
  it("Poster nur ohne verborgene Titel", async () => {
    const q = await regale(session(filter("label!=4K")));
    expect(q.data![0].titel.map((t) => t.ratingKey)).toEqual(["12", "13"]);
    expect(JSON.stringify(q)).not.toMatch(/\/img\/1[01]\//);
  });
  it("Plex-Fehler beim Filter: Regal ohne Poster", async () => {
    ausfall = true;
    const q = await regale(session(filter("label!=4K")));
    expect(q.data![0].titel).toEqual([]);
  });
  it("nicht auswertbarer Filter: Regal ohne Poster", async () => {
    expect((await regale(session(filter("contentRating=G")))).data![0].titel).toEqual([]);
  });
  it("Musikfilter prüft Alben über den Künstler und verbirgt Alben ohne prüfbaren Künstler", async () => {
    const s = { ...session(KEIN_FILTER), libs: [5] };
    expect((await regale(s)).data?.[0].titel.map((t) => t.ratingKey)).toEqual(["501", "502", "503"]);
    s.filter = { ...KEIN_FILTER, artist: parseFilter("label!=x") };
    expect((await regale(s)).data?.[0].titel.map((t) => t.ratingKey)).toEqual(["502"]);
  });
});

describe("Gerade beliebt", () => {
  it("verborgener Titel fällt aus allen Listen", async () => {
    const q = await beliebt(session(filter("label!=4K")));
    const titel = Object.values(q.data!).flat().map((b) => b.titel);
    expect(titel.length).toBeGreaterThan(0);
    expect(new Set(titel)).toEqual(new Set(["Film 12"]));
  });
  it("ohne Filter beide", async () => {
    expect(new Set(Object.values((await beliebt(session(KEIN_FILTER))).data!).flat().map((b) => b.titel))).toEqual(new Set(["Film 10", "Film 12"]));
  });
  it("ausgeblendete Bibliothek fehlt auch mit Plex-Freigabe in allen Listen", async () => {
    const q = await beliebt({ ...session(KEIN_FILTER), libs: [1, 2] });
    expect(new Set(Object.values(q.data!).flat().map((b) => b.titel))).toEqual(new Set(["Film 10", "Film 12"]));
  });
});

describe("Statistik", () => {
  it.each(["du", "server"] as const)("ausgeblendete Bibliothek wird vor Aufbau der Statistik entfernt (%s)", async (bereich) => {
    const q = await statistikDu({ ...session(KEIN_FILTER), libs: [1, 2] }, 30, bereich);
    expect(q.data?.filme.map((f) => f.titel)).toEqual(["Film 10", "Film 12"]);
    expect(vi.mocked(baueDu).mock.lastCall?.[0].tops.filme.map((f) => f.bibliothek)).toEqual([1, 1]);
  });
  it("Momente zeigen nur Titel aus sichtbaren Bibliotheken, auch wenn der Verlauf keine Bibliothek nennt", async () => {
    const q = await statistikDu({ ...session(KEIN_FILTER), libs: [1, 2, 3, 4] }, 30);
    expect(q.data?.meisteFolgen).toMatchObject({ serie: "Sichtbare Serie", folgen: 2, poster: "/img/23/poster?w=300" });
    expect(q.data?.marathon?.haupt).toBe("Sichtbare Serie");
  });
});

describe("Sammlungen", () => {
  it("rein verborgene Sammlung fehlt, gemischte zählt nur die sichtbaren", async () => {
    const q = await sammlungen(session(filter("label!=4K")), 1);
    const alle = q.data!;
    expect(alle.map((c) => c.ratingKey)).toEqual(["101"]);
    expect(alle[0].anzahl).toBe(2);
  });
  it("ohne Filter unverändert", async () => {
    const alle = (await sammlungen(session(KEIN_FILTER), 1)).data!;
    expect(alle.map((c) => [c.ratingKey, c.anzahl]).sort()).toEqual([["100", 1], ["101", 3], ["102", 2], ["103", 3], ["104", 4]]);
  });
  it("Plex-Fehler beim Filter: keine Sammlungen", async () => {
    ausfall = true;
    expect(((await sammlungen(session(filter("label!=4K")), 1)).data ?? [])).toEqual([]);
  });
});

describe("Deine Geräte", () => {
  const titel = async (s: Session) => ((await deineGeraete(s)).data ?? []).map((g) => g.beispiel?.titel);
  it("Beispiel nach dem Inhaltsfilter; ein anderer Filter nutzt nicht den Zwischenstand", async () => {
    expect(await titel(session(KEIN_FILTER))).toEqual(["Film 10"]);
    // gleicher Zwischenspeicher, aber jetzt mit Filter: Film 10 (4K) darf nicht mehr erscheinen
    expect(await titel(session(filter("label!=4K")))).toEqual(["Film 12"]);
  });
  it("Beispieltitel aus ausgeblendeter Bibliothek fehlt trotz Plex-Freigabe", async () => {
    expect(await titel({ ...session(KEIN_FILTER), libs: [1, 2] })).toEqual(["Film 10"]);
  });
  it("das Ausschlusslabel x und ein gesperrter Filter teilen keinen Zwischenstand", async () => {
    expect(await titel(session(filter("label!=x")))).toEqual(["Film 10"]);
    expect(await titel(session(filter("contentRating=G")))).toEqual([""]);
  });
});
