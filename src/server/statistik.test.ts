import { liesSpitze } from "./tautulli";
import { describe, expect, it, vi } from "vitest";
import { DE } from "@/i18n/test-sprache";
import fixtures from "./fixtures/statistik.json";
import { arten, baueDu, geraete, heatmap, heatmapSatz, marathon, serverZahlen, meisteFolgen, ortszeit, posterTitel, proTag, qualitaet, umgewandeltAuf, aufloesung, vergleiche, verlauf } from "./statistik";
import { liesReihe, liesSchau, liesTops, warneBeiAbschneiden, type EigeneTops, type Schau, type Tagesreihe } from "./tautulli";

const utc = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const schau = (iso: string, o: Partial<Schau> = {}): Schau => ({ start: utc(iso), sekunden: 1800, art: "episode", ratingKey: 1, serieKey: 100, titel: "Folge", serie: "Serie A", ...o });
const reihe = (tage: string[], tv: number[], filme = tv.map(() => 0)): Tagesreihe => ({
  categories: tage,
  series: [
    { name: "TV", data: tv },
    { name: "Movies", data: filme },
    { name: "Music", data: tv.map(() => 99) },
    { name: "Total", data: tv.map((v, i) => v + filme[i] + 99) },
  ],
});
const tage = (von: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(von) + i * 86400_000).toISOString().slice(0, 10));

describe("Parser", () => {
  it("Reihen: Zahlen und null bleiben erhalten, Fremdes wird abgelehnt", () => {
    const r = liesReihe({ categories: ["Sunday"], series: [{ name: "TV", data: [3, null] }] });
    expect(r.series[0].data).toEqual([3, null]);
    expect(() => liesReihe({ categories: "x" })).toThrow();
  });

  it("get_home_stats: nur Titel, Schlüssel und Zahlen, nie Namen oder top_users", () => {
    const roh = [
      { stat_id: "top_tv", rows: [{ title: "Serie A", rating_key: "21610", section_id: 2, total_plays: "5", total_duration: 100, friendly_name: "Fremde Person", user: "fremd" }] },
      { stat_id: "top_movies", rows: [{ title: "Film", rating_key: 5, section_id: 1, total_plays: 1, total_duration: 3600, friendly_name: "Fremde Person" }] },
      { stat_id: "top_libraries", rows: [{ section_id: 16, section_type: "show", total_plays: 4 }, { section_id: null }] },
      { stat_id: "top_platforms", rows: [{ platform: "tvOS", total_plays: 9 }, { platform: "" }] },
      { stat_id: "top_users", rows: [{ friendly_name: "Fremde Person", user_id: 7, total_plays: 1000 }] },
    ];
    const t = liesTops(roh);
    expect(t.serien).toEqual([{ titel: "Serie A", ratingKey: 21610, bibliothek: 2, plays: 5, sekunden: 100 }]);
    expect(t.filme[0]).toMatchObject({ titel: "Film", plays: 1, sekunden: 3600 });
    expect(t.bibliotheken).toEqual([{ id: 16, art: "show", plays: 4 }]);
    expect(t.plattformen).toEqual([{ plattform: "tvOS", plays: 9 }]);
    expect(JSON.stringify(t)).not.toMatch(/Fremde|fremd|top_users|user/);
  });

  it("get_history: Zeilen ohne Start fallen weg, Name und IP werden nicht übernommen", () => {
    const s = liesSchau({
      data: [
        { started: 1000, duration: "60", media_type: "episode", rating_key: 5, grandparent_rating_key: 1, title: "Folge", grandparent_title: "Serie", user: "Ich", ip_address: "10.0.0.5", friendly_name: "Ich" },
        { started: null, media_type: "movie" },
      ],
    });
    expect(s).toEqual([{ start: 1000, sekunden: 60, art: "episode", ratingKey: 5, serieKey: 1, titel: "Folge", serie: "Serie" }]);
  });
});

describe("Abschneiden von get_history", () => {
  it("warnt einmal je Quelle, wenn recordsFiltered größer ist als die Zeilen, nur mit Zahlen", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const roh = { recordsFiltered: "12", data: [{ title: "Geheimer Titel" }, {}] };
    warneBeiAbschneiden(roh, "Test-A", 2);
    warneBeiAbschneiden(roh, "Test-A", 2);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("2 of 12");
    expect(String(warn.mock.calls[0][0])).not.toContain("Geheimer");
    warneBeiAbschneiden({ recordsFiltered: 2, data: [{}, {}] }, "Test-B", 2);
    warneBeiAbschneiden({ data: [{}] }, "Test-C", 2);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("Zahlen und Vergleich", () => {
  it("proTag zählt Filme und Serien, nicht Musik und nicht Total", () => {
    expect(proTag(reihe(["a", "b"], [1, 2], [3, 0]))).toEqual([4, 2]);
  });

  it("vergleiche: letzte n Tage gegen die n davor, fehlender Vorzeitraum ist 0", () => {
    expect(vergleiche([1, 1, 2, 2, 3, 3], 2)).toEqual({ jetzt: 6, vorher: 4 });
    expect(vergleiche([5, 5], 2)).toEqual({ jetzt: 10, vorher: 0 });
  });

  it("Stunden: Sekunden der Vergleichszeiträume werden zu Stunden", () => {
    const t = tage("2026-09-10", 60);
    const sek = reihe(t, t.map((_, i) => (i < 30 ? 3600 : 7200)));
    const s = baueDu({ tage: 30, jetzt: utc("2026-11-08T12:00:00Z"), plays: reihe(t, t.map(() => 1)), dauer: sek, stream: reihe(t, []), tops: { serien: [], filme: [], bibliotheken: [], plattformen: [] }, schau: [], libs: [], poster: String, href: String, sprache: DE });
    expect(s.stunden).toEqual({ jetzt: 60, vorher: 30 });
    expect(s.plays).toEqual({ jetzt: 30, vorher: 30 });
  });
});

describe("Inhaltsfilter: Titel in Marathon und meisten Folgen", () => {
  const t = tage("2026-09-10", 60);
  const schau: Schau[] = [
    { start: utc("2026-11-07T20:00:00Z"), sekunden: 7200, art: "movie", ratingKey: 10, serieKey: null, titel: "Verborgener Film", serie: "" },
    { start: utc("2026-11-06T20:00:00Z"), sekunden: 1800, art: "episode", ratingKey: 21, serieKey: 20, titel: "Folge 1", serie: "Sichtbare Serie" },
    { start: utc("2026-11-06T21:00:00Z"), sekunden: 1800, art: "episode", ratingKey: 22, serieKey: 20, titel: "Folge 2", serie: "Sichtbare Serie" },
  ];
  const bau = (titelSichtbar?: (s: Schau) => boolean) =>
    baueDu({ tage: 30, jetzt: utc("2026-11-08T12:00:00Z"), plays: reihe(t, t.map(() => 1)), dauer: reihe(t, t.map(() => 60)), stream: reihe(t, []), tops: { serien: [], filme: [], bibliotheken: [], plattformen: [] }, schau, titelSichtbar, libs: [], poster: String, href: String, sprache: DE });
  it("ohne Filter: der Film dominiert den stärksten Tag", () => {
    expect(bau().marathon?.haupt).toBe("Verborgener Film");
  });
  it("verborgener Film erscheint weder im Marathon noch sonst als Text; die Heatmap zählt ihn weiter", () => {
    const s = bau((x) => x.ratingKey !== 10);
    expect(s.marathon?.haupt).toBe("Sichtbare Serie");
    expect(s.meisteFolgen).toEqual({ serie: "Sichtbare Serie", folgen: 2, poster: "20", href: "20" });
    expect(JSON.stringify(s)).not.toContain("Verborgener Film");
    expect(s.heatmap.flat().reduce((a, b) => a + b, 0)).toBe(3);
  });
  it("verborgene Serie fällt aus „meiste Folgen“", () => {
    expect(bau((x) => x.serieKey !== 20).meisteFolgen).toBeNull();
  });
});

describe("Verlauf", () => {
  it("30 Tage: ein Punkt je Tag, nur die letzten n", () => {
    const t = tage("2026-10-01", 40);
    const v = verlauf(t, t.map((_, i) => i), t.map(() => 60), 30);
    expect(v).toHaveLength(30);
    expect(v[0]).toEqual({ von: t[10], plays: 10, folgen: 0, filme: 0, sekunden: 60 });
  });

  it("365 Tage: Kalendermonate, die Ränder sind Teilmonate, die Summe bleibt", () => {
    const t = tage("2025-11-09", 365); // bis 2026-11-08
    const plays = t.map(() => 1);
    const v = verlauf(t, plays, plays.map(() => 10), 365);
    expect(v).toHaveLength(13);
    expect(v[0]).toMatchObject({ von: "2025-11-09", plays: 22, teil: "anfang" });
    expect(v[1]).toMatchObject({ von: "2025-12-01", plays: 31 });
    expect(v[1].teil).toBeUndefined();
    expect(v.at(-1)).toMatchObject({ von: "2026-11-01", plays: 8, teil: "ende" });
    expect(v.reduce((a, p) => a + p.plays, 0)).toBe(365);
  });

  it("Folgen und Filme je Monat getrennt", () => {
    const t = tage("2025-12-01", 31);
    expect(verlauf(t, t.map(() => 3), t.map(() => 0), 365, t.map(() => 2), t.map(() => 1))[0]).toMatchObject({ plays: 93, folgen: 62, filme: 31 });
  });

  it("Monat, der heute endet, ist kein Teilmonat", () => {
    const t = tage("2025-12-01", 31);
    expect(verlauf(t, t.map(() => 1), t.map(() => 0), 365)).toEqual([{ von: "2025-12-01", plays: 31, folgen: 0, filme: 0, sekunden: 0 }]);
  });
});

describe("Heatmap", () => {
  it("rechnet in der Zeit des Servers: Winter- und Sommerzeit, Wochentag Montag = 0", () => {
    expect(ortszeit(utc("2026-11-08T19:30:00Z"), DE.zeitzone)).toEqual({ datum: "2026-11-08", tag: 6, stunde: 20 });
    expect(ortszeit(utc("2026-07-12T18:30:00Z"), DE.zeitzone)).toEqual({ datum: "2026-07-12", tag: 6, stunde: 20 });
    expect(ortszeit(utc("2026-11-08T23:30:00Z"), DE.zeitzone)).toEqual({ datum: "2026-11-09", tag: 0, stunde: 0 });
  });

  it("zählt je Wochentag und Stunde", () => {
    const h = heatmap([schau("2026-11-08T19:10:00Z"), schau("2026-11-08T19:50:00Z"), schau("2026-11-09T07:00:00Z")], DE.zeitzone);
    expect(h[6][20]).toBe(2);
    expect(h[0][8]).toBe(1);
    expect(h.flat().reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("Satz nennt Wochentag und stärkste Stunde, bei zu wenig Daten keinen", () => {
    const viele = Array.from({ length: 12 }, (_, i) => schau(i < 8 ? "2026-11-08T19:10:00Z" : "2026-11-10T10:00:00Z"));
    expect(heatmapSatz(heatmap(viele, DE.zeitzone), DE.t)).toBe("Meist sonntags gegen 20 Uhr.");
    expect(heatmapSatz(heatmap(viele.slice(0, 5), DE.zeitzone), DE.t)).toBeNull();
  });
});

describe("Momente", () => {
  it("Marathon: der Tag mit der meisten Schauzeit, mit Titeln und Hauptserie", () => {
    const m = marathon([
      schau("2026-11-01T10:00:00Z", { sekunden: 3600, ratingKey: 1 }),
      schau("2026-11-08T10:00:00Z", { sekunden: 3600, ratingKey: 2, serie: "Serie B", serieKey: 200 }),
      schau("2026-11-08T11:00:00Z", { sekunden: 3600, ratingKey: 3, serie: "Serie B", serieKey: 200 }),
      schau("2026-11-08T12:00:00Z", { sekunden: 1800, ratingKey: 4, art: "movie", titel: "Film", serie: "", serieKey: null }),
      schau("2026-11-08T13:00:00Z", { sekunden: 9999, art: "track" }),
    ], DE.zeitzone);
    expect(m).toEqual({ datum: "2026-11-08", sekunden: 9000, titel: 3, haupt: "Serie B" });
    expect(marathon([], DE.zeitzone)).toBeNull();
  });

  it("Tag richtet sich nach der Zeit des Servers, nicht nach UTC", () => {
    expect(marathon([schau("2026-11-08T23:30:00Z", { sekunden: 600 })], DE.zeitzone)?.datum).toBe("2026-11-09");
  });

  it("Serie mit den meisten verschiedenen Folgen: Wiederholungen zählen einmal, eine Folge reicht nicht", () => {
    const s = [schau("2026-11-01T10:00:00Z", { ratingKey: 1 }), schau("2026-11-02T10:00:00Z", { ratingKey: 1 }), schau("2026-11-03T10:00:00Z", { ratingKey: 2 }), schau("2026-11-04T10:00:00Z", { ratingKey: 9, serieKey: 7, serie: "Serie C" })];
    expect(meisteFolgen(s)).toEqual({ serie: "Serie A", serieKey: 100, folgen: 2 });
    expect(meisteFolgen([s[3]])).toBeNull();
  });
});

describe("Anteile", () => {
  const tops = (o: Partial<EigeneTops>): EigeneTops => ({ serien: [], filme: [], bibliotheken: [], plattformen: [], ...o });

  it("Arten: Filme, Serien und Anime (nach Liste), nur aus den übergebenen Bibliotheken", () => {
    const t = tops({ bibliotheken: [{ id: 1, art: "movie", plays: 10 }, { id: 11, art: "movie", plays: 5 }, { id: 2, art: "show", plays: 40 }, { id: 16, art: "show", plays: 3 }, { id: 4, art: "artist", plays: 99 }, { id: 13, art: "movie", plays: 99 }, { id: 5, art: "movie", plays: 7 }] });
    expect(arten(t, [1, 2, 4, 11, 16], [16], DE.t).map(({ name, plays }) => ({ name, plays }))).toEqual([{ name: "Serien", plays: 40 }, { name: "Filme", plays: 15 }, { name: "Anime", plays: 3 }]);
    expect(arten(t, [1], [], DE.t).map(({ name, plays }) => ({ name, plays }))).toEqual([{ name: "Filme", plays: 10 }]);
    // ohne Anime-Liste zählt eine Serienbibliothek als Serien
    expect(arten(t, [16], [], DE.t).map(({ name, plays }) => ({ name, plays }))).toEqual([{ name: "Serien", plays: 3 }]);
  });

  it("Geräte: nach Marke zusammengefasst, nach Anteil sortiert, Rest als Weitere", () => {
    const g = geraete(tops({ plattformen: [{ plattform: "Chrome", plays: 5 }, { plattform: "tvOS", plays: 50 }, { plattform: "Chrome", plays: 2 }, { plattform: "iOS", plays: 4 }, { plattform: "Windows", plays: 3 }, { plattform: "macOS", plays: 2 }, { plattform: "Roku", plays: 1 }, { plattform: "webOS", plays: 1 }] }), DE.t);
    expect(g.map((x) => [x.name, x.plays])).toEqual([["Apple TV", 50], ["Chrome", 7], ["iPhone und iPad", 4], ["Windows", 3], ["Mac", 2], ["Weitere", 2]]);
    expect(g[0].marke).toBe("appletv");
  });

  it("Qualität: Direct Play und Direct Stream sind Original, die letzten n Tage zählen", () => {
    const t: Tagesreihe = { categories: ["a", "b", "c"], series: [{ name: "Direct Play", data: [9, 5, 3] }, { name: "Direct Stream", data: [9, 1, 0] }, { name: "Transcode", data: [9, 1, 1] }] };
    expect(qualitaet(t, 2)).toEqual({ original: 9, umgewandelt: 2, direkt: 8, kopie: 1 });
  });

  it("Auflösung: doppelte 4K zusammen, 576p und 480p als SD, die meisten zuerst", () => {
    const t: Tagesreihe = { categories: ["1080p", "720p", "4K", "576p", "4K", "SD", "480p"], series: [{ name: "Direct Play", data: [10, 5, 2, 1, 1, 0, 1] }, { name: "Transcode", data: [4, 0, 0, 1, 0, 1, 0] }] };
    expect(aufloesung(t)).toEqual([{ name: "1080p", plays: 14 }, { name: "720p", plays: 5 }, { name: "SD", plays: 4 }, { name: "4K", plays: 3 }]);
    expect(aufloesung(null)).toEqual([]);
  });

  it("Umwandlung je Gerät: nur Geräte mit Umwandlung, die meisten zuerst, ohne Angabe nicht gezählt", () => {
    const w = (plattform: string, entscheidung?: string) => schau("2026-11-01T10:00:00Z", { plattform, entscheidung });
    const r = umgewandeltAuf([w("Chrome", "transcode"), w("Chrome", "transcode"), w("Chrome", "direct play"), w("tvOS", "direct play"), w("iOS", "transcode"), w("iOS", "copy"), w("Windows")], DE.t);
    expect(r).toEqual([{ name: "Chrome", marke: "chrome", plays: 3, umgewandelt: 2 }, { name: "iPhone und iPad", marke: "ios", plays: 2, umgewandelt: 1 }]);
  });
});

describe("Poster", () => {
  const z = (titel: string, ratingKey: number | null, bibliothek: number | null, plays = 1) => ({ titel, ratingKey, bibliothek, plays, sekunden: plays * 60 });
  it("nur Titel aus den übergebenen Bibliotheken, Titel nur einmal, begrenzt", () => {
    const r = posterTitel([z("A", 1, 2, 9), z("A", 11, 12, 8), z("B", 2, 13), z("C", 3, 5), z("D", null, 2), z("E", 4, 2), z("F", 5, 2)], [2, 12], (rk) => `/p/${rk}`, (rk) => `/h/${rk}`, 2);
    expect(r).toEqual([{ titel: "A", plays: 9, sekunden: 540, poster: "/p/1", href: "/h/1" }, { titel: "E", plays: 1, sekunden: 60, poster: "/p/4", href: "/h/4" }]);
  });
});

describe("Aufnahme der echten Daten (Fixtures)", () => {
  const roh = fixtures as unknown as { stand: number; plays: Tagesreihe; dauer: Tagesreihe; stream: Tagesreihe; tops: Record<string, EigeneTops>; schau: Schau[] };
  const bau = (tage: 30 | 365, libs = [1, 2, 4, 11, 12, 16]) => baueDu({ tage, jetzt: roh.stand, plays: roh.plays, dauer: roh.dauer, stream: roh.stream, tops: roh.tops[tage], schau: roh.schau, libs, poster: String, href: String, sprache: DE });

  it("ergibt für beide Zeiträume sinnvolle Werte", () => {
    for (const t of [30, 365] as const) {
      const s = bau(t);
      expect(s.stunden.jetzt).toBeGreaterThan(0);
      expect(s.plays.jetzt).toBeGreaterThan(0);
      expect(s.heatmap.flat().reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
      expect(s.heatmapSatz).toMatch(/^Meist \w+ gegen \d+ Uhr\.$/);
      expect(s.marathon?.sekunden).toBeGreaterThan(3600);
      expect(s.verlauf.reduce((a, p) => a + p.plays, 0)).toBe(s.plays.jetzt);
    }
    expect(bau(30).verlauf).toHaveLength(30);
  });

  it("zeigt nichts aus Bibliotheken außerhalb der übergebenen", () => {
    const s = bau(365, [1]);
    expect(s.arten.map((a) => a.name)).toEqual(["Filme"]);
    expect(s.serien).toEqual([]);
  });
});

describe("Kennzahlen der Startseite", () => {
  // Sonntag, 2.11.2025, 20:15 Uhr in Berlin
  const so20 = Date.UTC(2025, 10, 2, 19, 15) / 1000;
  const p = (userId: number, o: Partial<{ start: number; dauer: number; typ: string; entscheidung: string }> = {}) => ({ userId, start: so20, dauer: 3600, typ: "episode", entscheidung: "direct play", ...o });

  it("Stunden, Original-Anteil und Hauptzeit, getrennt nach allen und der Person", () => {
    const plays = [...Array.from({ length: 10 }, () => p(1)), p(2, { entscheidung: "transcode", dauer: 1800 }), p(2, { typ: "track", dauer: 99_999 })];
    const z = serverZahlen(plays, 2, DE.zeitzone);
    expect(z.alle.stunden).toBe(10.5);
    expect(z.alle.original).toBeCloseTo(10 / 11);
    expect(z.alle.zeit).toEqual({ tag: 6, stunde: 20 });
    expect(z.du).toEqual({ stunden: 0.5, original: 0, zeit: null });
  });

  it("ohne Wiedergaben: null statt 0 %", () => {
    expect(serverZahlen([], 1, DE.zeitzone).alle).toEqual({ stunden: 0, original: null, zeit: null });
  });
});

describe("Spitze gleichzeitiger Streams", () => {
  const stat = { stat_id: "most_concurrent", rows: [{ title: "Concurrent Transcodes", count: 3, started: "1" }, { title: "Concurrent Streams", count: 5, started: "1793747994" }] };
  it("liest Objekt (mit stat_id) und Liste (ohne)", () => {
    expect(liesSpitze(stat)).toEqual({ anzahl: 5, start: 1793747994 });
    expect(liesSpitze([stat])).toEqual({ anzahl: 5, start: 1793747994 });
    expect(liesSpitze({ stat_id: "most_concurrent", rows: [] })).toBeNull();
  });
});
