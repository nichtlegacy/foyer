import { describe, expect, it, vi } from "vitest";
import { DE } from "@/i18n/test-sprache";
import { bewertungenAus, dauerText, filmMeta, mische, serienMeta } from "./format";
import { gruppiereNeu, neuesteTitel, parseInhaltsfilter, parseMeta, parseSharedServers, sammlungenVon, titelMitLabel, zuordnung } from "./plex";
import { _resetConfig } from "./config";
import { cache } from "./cache";

const xml = `<?xml version="1.0"?><MediaContainer>
<SharedServer id="1" username="a" email="a@x" userID="111" accessToken="GEHEIM1" allLibraries="0" filterMovies="label!=4K">
  <Section id="9" key="16" title="Anime" type="show" shared="1"/>
  <Section id="8" key="13" title="Demo" type="movie" shared="0"/>
  <Section id="7" key="1" title="Filme" type="movie" shared="1"/>
</SharedServer>
<SharedServer id="2" userID="222" accessToken="GEHEIM2" allLibraries="1"></SharedServer>
<SharedServer id="3" userID="333" accessToken="GEHEIM3" allLibraries="0"></SharedServer>
</MediaContainer>`;

describe("shared_servers", () => {
  it("liest freigegebene Bibliotheken je Plex-ID", () => {
    expect(parseSharedServers(xml)).toEqual({ 111: [16, 1], 222: null, 333: [] });
  });
  it("übernimmt keine Zugangsdaten", () => {
    expect(JSON.stringify(parseSharedServers(xml))).not.toContain("GEHEIM");
  });
  it("selbstschließende Freigabe ohne Bibliotheken bekommt nicht die Bibliotheken der nächsten Person", () => {
    const x = `<MediaContainer><SharedServer userID="444" allLibraries="0"/><SharedServer userID="555" allLibraries="0"><Section key="5" shared="1"/></SharedServer></MediaContainer>`;
    expect(parseSharedServers(x)).toEqual({ 444: [], 555: [5] });
  });
  it("ignoriert Einträge ohne gültige userID und nicht geteilte Sections", () => {
    const x = `<MediaContainer><SharedServer userID="" allLibraries="1"></SharedServer><SharedServer userID="-3"></SharedServer><SharedServer userID="7"><Section key="2" shared="0"/></SharedServer></MediaContainer>`;
    expect(parseSharedServers(x)).toEqual({ 7: [] });
  });
});

describe("shared_servers: Inhaltsfilter", () => {
  const filter = (attrs: string) => parseInhaltsfilter(`<MediaContainer><SharedServer userID="5" allLibraries="1" filterAll="" filterMovies="" filterMusic="" filterPhotos="" filterTelevision="" ${attrs}/></MediaContainer>`)[5];
  it("Label-Ausschluss je Art; Personen ohne Filter fehlen", () => {
    const f = parseInhaltsfilter(xml);
    expect(f[111]).toEqual({ movie: { ohne: ["4k"], gesperrt: false }, show: { ohne: [], gesperrt: false }, artist: { ohne: [], gesperrt: false } });
    expect(Object.keys(f)).toEqual(["111"]);
  });
  it("Werte durch Komma, mehrere Bedingungen durch | oder &amp;", () => {
    expect(filter('filterMovies="label!=4KRemux,4K"').movie).toEqual({ ohne: ["4k", "4kremux"], gesperrt: false });
    expect(filter('filterTelevision="label!=a|label!=b&amp;label!=c"').show).toEqual({ ohne: ["a", "b", "c"], gesperrt: false });
  });
  it("nicht auswertbar → gesperrt, auch bei unbekanntem filter-Feld", () => {
    expect(filter('filterMovies="contentRating=G,PG"').movie.gesperrt).toBe(true);
    expect(filter('filterNeu="label=X"').movie.gesperrt).toBe(true);
  });
  it("übernimmt keine Zugangsdaten", () => {
    expect(JSON.stringify(parseInhaltsfilter(xml))).not.toContain("GEHEIM");
  });
  it("selbstschließende Freigabe mit Filter bekommt nicht den Filter der nächsten Person", () => {
    const x = `<MediaContainer><SharedServer userID="1" allLibraries="0"/><SharedServer userID="2" allLibraries="0" filterMovies="label!=4K"><Section key="5" shared="1"/></SharedServer></MediaContainer>`;
    expect(Object.keys(parseInhaltsfilter(x))).toEqual(["2"]);
    expect(parseSharedServers(x)).toEqual({ 1: [], 2: [5] });
  });
});

describe("Zuordnung Plex-Konto → Bibliotheken", () => {
  const f = { adminId: 1, nutzer: { 111: [16, 1], 222: null, 333: [] }, filter: {} };
  const alle = [1, 2, 5, 16];
  it("Owner ist Admin mit allen Bibliotheken", () => {
    expect(zuordnung(f, 1, alle)).toEqual({ libs: alle, admin: true });
  });
  it("geteilte Person: genau ihre Bibliotheken, allLibraries: alle, nie Admin", () => {
    expect(zuordnung(f, 111, alle)).toEqual({ libs: [16, 1], admin: false });
    expect(zuordnung(f, 222, alle)).toEqual({ libs: alle, admin: false });
  });
  it("Freigabe ohne Bibliotheken: angemeldet, aber leer", () => {
    expect(zuordnung(f, 333, alle)).toEqual({ libs: [], admin: false });
  });
  it("ohne Freigabe (nie gehabt oder entzogen): null", () => {
    expect(zuordnung(f, 999, alle)).toBeNull();
    expect(zuordnung({ adminId: 1, nutzer: {}, filter: {} }, 111, alle)).toBeNull();
  });
});

describe("Formate", () => {
  it("Dauer", () => {
    expect(dauerText(104 * 60_000, DE.t)).toBe("1 Std. 44 Min.");
    expect(dauerText(29 * 60_000, DE.t)).toBe("29 Min.");
    expect(dauerText(120 * 60_000, DE.t)).toBe("2 Std.");
    expect(dauerText(0, DE.t)).toBeNull();
    expect(dauerText(null, DE.t)).toBeNull();
  });
  it("Metazeilen", () => {
    expect(filmMeta(2026, 104 * 60_000, DE.t)).toBe("2026 · 1 Std. 44 Min.");
    expect(filmMeta(null, 29 * 60_000, DE.t)).toBe("29 Min.");
    expect(serienMeta(2, 2, DE.t)).toBe("Staffel 2 · 2 neue Folgen");
    expect(serienMeta(1, 1, DE.t)).toBe("Staffel 1 · 1 neue Folge");
    expect(serienMeta(0, 3, DE.t)).toBe("Specials · 3 neue Folgen");
  });
  it("mischen behält alle Elemente", () => {
    const a = Array.from({ length: 30 }, (_, i) => i);
    expect(mische(a).sort((x, y) => x - y)).toEqual(a);
  });
});

describe("Neu hinzugefügt: Serien aus Folgen", () => {
  const folge = (rk: string, show: string, titel: string, staffel: number, added: number) => ({ ratingKey: rk, grandparentRatingKey: show, grandparentTitle: titel, parentIndex: staffel, addedAt: added });
  it("gruppiert je Serie, zählt neue Folgen der neuesten Staffel", () => {
    const t = 1_000_000;
    const r = gruppiereNeu([folge("1", "A", "Aoashi", 2, t), folge("2", "A", "Aoashi", 2, t - 100), folge("3", "A", "Aoashi", 1, t - 200), folge("4", "B", "Blocks", 0, t - 300), folge("5", "A", "Aoashi", 2, t - 30 * 86400)], "show");
    expect(r).toEqual([
      { typ: "show", ratingKey: "A", titel: "Aoashi", staffel: 2, neu: 2, addedAt: t },
      { typ: "show", ratingKey: "B", titel: "Blocks", staffel: 0, neu: 1, addedAt: t - 300 },
    ]);
  });
  it("Filme: alle aus dem Zeitraum, neueste zuerst (die Grenze setzt auswahl())", () => {
    const filme = Array.from({ length: 20 }, (_, i) => ({ ratingKey: String(i), title: `F${i}`, addedAt: i, year: 2020, duration: 60_000 * 90 }));
    const r = gruppiereNeu(filme, "movie");
    expect(r).toHaveLength(20);
    expect(r[0]).toMatchObject({ ratingKey: "19", titel: "F19" });
  });
});

describe("Bewertungen aus Plex", () => {
  const r = [
    { image: "imdb://image.rating", value: 4.7, type: "audience" },
    { image: "rottentomatoes://image.rating.rotten", value: 2.3, type: "critic" },
    { image: "rottentomatoes://image.rating.upright", value: 7.5, type: "audience" },
    { image: "themoviedb://image.rating", value: 5.2, type: "audience" },
  ];
  it("Filme: Tomatometer und Popcornmeter in Prozent mit Urteil", () => {
    expect(bewertungenAus(r, "movie")).toEqual([
      { quelle: "rt", wert: 23, positiv: false },
      { quelle: "rt-publikum", wert: 75, positiv: true },
    ]);
  });
  it("Serien: nur IMDb, auch wenn Rotten Tomatoes da ist", () => {
    expect(bewertungenAus(r, "show")).toEqual([{ quelle: "imdb", wert: 4.7 }]);
  });
  it("Ersatz: Film ohne Rotten Tomatoes → IMDb, ohne IMDb → TMDB in Prozent, ohne alles leer", () => {
    expect(bewertungenAus([r[0], r[3]], "movie")).toEqual([{ quelle: "imdb", wert: 4.7 }]);
    expect(bewertungenAus([{ image: "themoviedb://image.rating", value: 6.9, type: "audience" }], "show")).toEqual([{ quelle: "tmdb", wert: 69 }]);
    expect(bewertungenAus(undefined, "movie")).toEqual([]);
  });
});

describe("parseMeta", () => {
  it("Titel: Bibliothek aus dem Eintrag", () => {
    const m = parseMeta({ MediaContainer: { Metadata: [{ ratingKey: "10", type: "movie", title: "Film", librarySectionID: 1, thumb: "/library/metadata/10/thumb/1" }] } });
    expect(m).toMatchObject({ bibliothek: 1, typ: "movie", thumb: "/library/metadata/10/thumb/1" });
  });
  it("Titel, die der Filter betrifft: Folge und Staffel gehören zur Serie, Sammlung zählt ihre Einträge", () => {
    const meta = (x: object) => parseMeta({ MediaContainer: { librarySectionID: 2, Metadata: [{ ratingKey: "30", title: "T", ...x }] } });
    expect(meta({ type: "movie" })).toMatchObject({ titelKey: "30", anzahl: null });
    expect(meta({ type: "show" })).toMatchObject({ titelKey: "30" });
    expect(meta({ type: "season", parentRatingKey: "20" })).toMatchObject({ titelKey: "20" });
    expect(meta({ type: "episode", parentRatingKey: "21", grandparentRatingKey: "20" })).toMatchObject({ titelKey: "20" });
    expect(meta({ type: "collection", childCount: 7 })).toMatchObject({ titelKey: "30", anzahl: 7 });
  });
  it("bei Album und Stück gelten die Labels des Künstlers; ungültige Verweise zählen als fehlend", () => {
    const meta = (x: object) => parseMeta({ MediaContainer: { librarySectionID: 8, Metadata: [{ ratingKey: 81, ...x }] } });
    expect(meta({ type: "artist" })?.titelKey).toBe("81");
    expect(meta({ type: "album", parentRatingKey: 70 })?.titelKey).toBe("70");
    expect(meta({ type: "track", parentRatingKey: 80, grandparentRatingKey: 70 })?.titelKey).toBe("70");
    expect(meta({ type: "album", parentRatingKey: null })?.titelKey).toBe("");
  });
  it("Sammlung: Bibliothek nur im Container (Antwort von Plex 1.43)", () => {
    const m = parseMeta({
      MediaContainer: { size: 1, librarySectionID: 1, librarySectionTitle: "Filme", Metadata: [{ ratingKey: "9100", type: "collection", subtype: "movie", title: "Neu diese Woche", thumb: "/library/metadata/9100/thumb/1794135615", childCount: 30 }] },
    });
    expect(m).toMatchObject({ bibliothek: 1, typ: "collection", titel: "Neu diese Woche", thumb: "/library/metadata/9100/thumb/1794135615", art: null });
  });
  it("ohne Bibliothek (z. B. Playlist) → null, der Bild-Proxy antwortet dann 404", () => {
    expect(parseMeta({ MediaContainer: { Metadata: [{ ratingKey: "9", type: "playlist", title: "Meine Liste", thumb: "/x" }] } })).toBeNull();
  });
});

it("Plex fragt Labels für Künstler ab und ordnet Alben Künstlern zu", async () => {
  const lib = { id: 8, typ: "artist" as const, name: "Musik" };
  const abrufe: string[] = [];
  vi.stubGlobal("fetch", async (input: URL) => {
    const u = new URL(input);
    if (u.pathname.endsWith("/label")) return Response.json({ MediaContainer: { Directory: [{ key: 33, title: "X" }] } });
    const typ = u.searchParams.get("type");
    abrufe.push(`${typ}:${u.searchParams.get("label")}`);
    const metadata = typ === "8" ? [{ ratingKey: 70 }] : [
      { ratingKey: 81, type: "album", parentRatingKey: 70, thumb: "/thumb" },
      { ratingKey: 82, type: "album", parentRatingKey: null, thumb: "/thumb" },
      { ratingKey: 83, type: "unbekannt", parentRatingKey: 70, thumb: "/thumb" },
    ];
    return Response.json({ MediaContainer: { Metadata: metadata } });
  });
  for (const [k, v] of Object.entries({
    PLEX_URL: "https://plex.test", PLEX_TOKEN: "test", TAUTULLI_URL: "https://tautulli.test", TAUTULLI_KEY: "test",
    FOYER_SESSION_SECRET: "x".repeat(32), FOYER_PUBLIC_URL: "https://foyer.test",
  })) vi.stubEnv(k, v);
  try {
    expect((await titelMitLabel(lib, "x")).data).toEqual({ "70": [] });
    const q = await neuesteTitel(lib, 10);
    expect(q.data?.map((t) => [t.ratingKey, t.titelKey])).toEqual([["81", "70"], ["82", undefined], ["83", undefined]]);
    expect(abrufe).toEqual(["8:33", "9:null"]);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    _resetConfig();
    cache.clear();
  }
});

it("Plex-Metadaten markieren Smart-, Label- und Episodensammlungen in Liste und Einzelabruf", async () => {
  const sammlungen = [
    { smart: "1", subtype: "movie" },
    { Label: [{ tag: "X" }], subtype: "movie" },
    { subtype: "episode" },
    { smart: 0, Label: [], subtype: "movie" },
  ].map((c, i) => ({ ...c, ratingKey: i + 1, title: `Sammlung ${i + 1}`, type: "collection" }));
  vi.stubGlobal("fetch", async () => Response.json({ MediaContainer: { Metadata: sammlungen } }));
  for (const [k, v] of Object.entries({
    PLEX_URL: "https://plex.test", PLEX_TOKEN: "test", TAUTULLI_URL: "https://tautulli.test", TAUTULLI_KEY: "test",
    FOYER_SESSION_SECRET: "x".repeat(32), FOYER_PUBLIC_URL: "https://foyer.test",
  })) vi.stubEnv(k, v);
  try {
    const q = await sammlungenVon({ id: 1, name: "Filme", typ: "movie" }, true);
    expect(q.data?.map((c) => c.filterUnsicher)).toEqual([true, true, true, false]);
    expect(sammlungen.map((c) => parseMeta({ MediaContainer: { librarySectionID: 1, Metadata: [c] } })?.sammlungFilterUnsicher))
      .toEqual([true, true, true, false]);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    _resetConfig();
    cache.clear();
  }
});
