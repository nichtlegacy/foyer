import { describe, expect, it } from "vitest";
import { DE } from "@/i18n/test-sprache";
import { aggregiere, codecName, kanalName, marke, MAX_SEQ } from "./geraete";
import type { StreamDaten, Wiedergabe } from "./tautulli";

const w = (rowId: number, o: Partial<Wiedergabe> = {}): Wiedergabe => ({ rowId, start: 1000 - rowId, player: "Apple TV", produkt: "Plex for Apple TV", plattform: "tvOS", titel: "Serie", vollerTitel: "Serie - Folge", medium: "show", titelKey: 1, ...o });
const s = (o: Partial<StreamDaten> = {}): StreamDaten => ({
  videoEntscheidung: "direct play", tonEntscheidung: "direct play", videoCodec: "h264", videoAufloesung: "1080p", streamVideoCodec: "h264", streamVideoAufloesung: "1080p",
  tonCodec: "eac3", tonKanaele: 6, streamTonCodec: "eac3", streamTonKanaele: 6, ...o,
});

describe("Namen", () => {
  it("Codecs und Kanäle lesbar", () => {
    expect([codecName("h264"), codecName("hevc"), codecName("eac3"), codecName("ac3"), codecName("dca"), codecName("truehd"), codecName("aac"), codecName("xyz")]).toEqual(["H.264", "HEVC", "Dolby Digital Plus", "Dolby Digital", "DTS", "Dolby TrueHD", "AAC", "XYZ"]);
    expect([kanalName(2, DE.t), kanalName(6, DE.t), kanalName(8, DE.t), kanalName(null, DE.t)]).toEqual(["Stereo", "5.1", "7.1", ""]);
  });

  it("Marke aus Produkt und Plattform", () => {
    expect(marke("Plex for Apple TV", "tvOS")).toBe("appletv");
    expect(marke("Plex for iOS", "iOS")).toBe("ios");
    expect(marke("Plex for Samsung", "Tizen")).toBe("samsung");
    expect(marke("", "Android")).toBe("android");
    expect(marke("Plex for LG", "webOS")).toBe("lg");
    expect(marke("Plex for PlayStation 5", "PlayStation")).toBe("playstation");
    expect(marke("Plex for Android (TV)", "Android")).toBe("androidtv");
    expect(marke("Plex for Amazon FireTV", "Android")).toBe("firetv");
    expect(marke("Plex for Android (Mobile)", "Android")).toBe("android");
    expect(marke("Plex for Mac", "macOS")).toBe("mac");
    expect(marke("Plex for Windows", "Windows")).toBe("windows");
    expect(marke("Plex Web", "Chrome")).toBe("chrome");
    expect(marke("Plex Web", "Microsoft Edge")).toBe("edge");
    expect(marke("Plex Web", "Firefox")).toBe("firefox");
    expect(marke("Plex Web", "Safari")).toBe("safari");
    expect(marke("Infuse-Direct", "tvOS")).toBe("infuse");
    expect(marke("Plezy", "Android")).toBe("plezy");
    expect(marke("Plex for Smart TVs", "zeasn")).toBe("unbekannt");
  });
});

describe("Geräte-Aggregation: Inhaltsfilter", () => {
  it("verborgene Titel zählen mit, erscheinen aber nie als Text", () => {
    const plays = [w(1, { titel: "Verborgen", vollerTitel: "Verborgen - Folge", titelKey: 9 }), w(2, { titel: "Sichtbar", vollerTitel: "Sichtbar - Folge", titelKey: 8 }), w(3, { titel: "Verborgen", titelKey: 9 })];
    const streams = new Map<number, StreamDaten | null>([
      [1, s({ videoEntscheidung: "transcode", streamVideoCodec: "h264" })],
      [2, s({ videoEntscheidung: "transcode", streamVideoCodec: "h264" })],
      [3, s({ videoEntscheidung: "transcode", streamVideoCodec: "h264" })],
    ]);
    const [g] = aggregiere(plays, streams, DE.t, (x) => x.titelKey !== 9);
    expect(g.plays).toBe(3);
    expect(g.analysiert).toBe(3);
    expect(g.beispiel?.titel).toBe("Sichtbar - Folge");
    expect(g.bildUmgewandeltBei).toEqual(["Sichtbar"]);
    expect(JSON.stringify(g)).not.toContain("Verborgen");
  });
  it("alles verborgen: kein Titel, die Zahlen bleiben", () => {
    const [g] = aggregiere([w(1)], new Map([[1, s()]]), DE.t, () => false);
    expect(g.beispiel?.titel).toBe("");
    expect(g.beispiel?.bild[0]).not.toBe("nicht erfasst");
    expect(g.plays).toBe(1);
  });
  it("ohne Stream-Daten kein Signalweg statt „Unbekannt“", () => {
    const [g] = aggregiere([w(1)], new Map(), DE.t, () => true);
    expect(g.beispiel).toBeNull();
    expect(g.plays).toBe(1);
  });
});

describe("Geräte-Aggregation", () => {
  it("gruppiert nach Gerät und App, getrennt nach Bild und Ton", () => {
    const plays = [
      w(1, { player: "Chrome", produkt: "Plex Web", plattform: "Chrome", titel: "HIMYM", vollerTitel: "HIMYM - Ballast" }),
      w(2, { player: "Chrome", produkt: "Plex Web", plattform: "Chrome" }),
      w(3, { player: "Chrome", produkt: "Plex Web", plattform: "Chrome", titel: "Family Guy" }),
      w(4),
      w(5),
    ];
    const streams = new Map<number, StreamDaten | null>([
      [1, s({ tonEntscheidung: "transcode", streamTonCodec: "aac", streamTonKanaele: 2 })],
      [2, s()],
      [3, s({ videoEntscheidung: "transcode", tonEntscheidung: "transcode", streamVideoCodec: "h264" })],
      [4, s({ videoEntscheidung: "copy", tonEntscheidung: "copy" })],
      // 5 ohne Stream-Daten
    ]);
    const g = aggregiere(plays, streams, DE.t);
    expect(g.map((x) => [x.name, x.plays, x.analysiert])).toEqual([["Chrome", 3, 3], ["Apple TV", 2, 1]]);
    const chrome = g[0];
    expect(chrome.app).toBe("Plex Web");
    expect(chrome.marke).toBe("chrome");
    expect(chrome.seq).toEqual(["a", "o", "v"]);
    expect(chrome.bildOriginal).toBe(2);
    expect(chrome.tonOriginal).toBe(1);
    expect(chrome.bildUmgewandeltBei).toEqual(["Family Guy"]);
    expect(chrome.beispiel).toEqual({ titel: "HIMYM - Ballast", bild: ["H.264 1080p", "H.264 1080p", true], ton: ["Dolby Digital Plus 5.1", "AAC Stereo", false] });
    const atv = g[1];
    expect(atv.app).toBe("Plex für Apple TV");
    expect(atv.marke).toBe("appletv");
    expect(atv.seq).toEqual(["o"]);
    expect(atv.bildOriginal).toBe(1);
  });

  it("begrenzt die Folge auf 30 und bleibt ohne Stream-Daten gültig", () => {
    const plays = Array.from({ length: 50 }, (_, i) => w(i + 1));
    const streams = new Map(plays.map((p) => [p.rowId, s()] as const));
    expect(aggregiere(plays, streams, DE.t)[0].seq).toHaveLength(MAX_SEQ);
    const leer = aggregiere(plays, new Map(), DE.t);
    expect(leer[0]).toMatchObject({ plays: 50, analysiert: 0, seq: [], bildOriginal: 0 });
  });

  it("zählt Wiedergaben ohne Gerätenamen unter Plattform", () => {
    expect(aggregiere([w(1, { player: "", plattform: "Android", produkt: "Plex for Android (Mobile)" })], new Map(), DE.t)[0].name).toBe("Android");
  });
});
