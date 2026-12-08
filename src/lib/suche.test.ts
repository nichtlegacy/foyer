import { describe, expect, it } from "vitest";
import { DE } from "@/i18n/test-sprache";
import { hilfeIndex } from "./hilfe";
import { haeufig, markiere, suche, type Treffer } from "./suche";
import { grundIndex } from "./suchindex";

const I: Treffer[] = [
  { t: "Samsung", s: "Anleitung · Fernseher", href: "/geraete/samsung" },
  { t: "Film ruckelt oder lädt lange", s: "Hilfe · Wiedergabe", k: "buffering stockt", href: "/hilfe/ruckelt" },
  { t: "Privatsphäre in Plex", s: "Anleitung · Konto", k: "discover together", href: "/geraete/privatsphaere" },
];

describe("suche (kleiner Index)", () => {
  it("findet über Präfix", () => expect(suche("sams", I)[0].t).toBe("Samsung"));
  it("verzeiht einen Tippfehler", () => expect(suche("samsng", I)[0]?.t).toBe("Samsung"));
  it("faltet Umlaute", () => expect(suche("privatsphare", I)[0]?.t).toBe("Privatsphäre in Plex"));
  it("liefert nichts bei Unsinn", () => expect(suche("xyzq", I)).toEqual([]));
  it("zeigt ohne Eingabe die ersten Einträge", () => expect(suche("", I)).toHaveLength(3));
});

// Echte Anfragen gegen den echten Index, ausgeloggt (so sieht ihn jeder Besucher)
const AUS = [...grundIndex(DE), ...hilfeIndex(DE)];
const hrefs = (q: string, n = 3, index = AUS) => suche(q, index, n).map((h) => h.href);
const top = (q: string, index = AUS) => hrefs(q, 1, index)[0];

describe("Tippfehler", () => {
  it.each([
    ["untertiel", "/hilfe/untertitel"],
    ["untertietl", "/hilfe/untertitel"],
    ["samsnug", "/geraete/samsung"],
    ["playstaton", "/geraete/playstation"],
    ["ladekries", "/hilfe/tv-ladekreis"],
    ["surround ton", "/hilfe/surround-ton"],
    ["suround", "/hilfe/surround-ton"],
  ])("%s", (q, href) => expect(top(q)).toBe(href));
});

describe("Umgangssprache und Synonyme", () => {
  it.each([
    ["buffert", "/hilfe/film-ruckelt"],
    ["ruckelt", "/hilfe/film-ruckelt"],
    ["laggt", "/hilfe/film-ruckelt"],
    ["kein ton", "/hilfe/ton-probleme"],
    ["stumm", "/hilfe/ton-probleme"],
    ["falsche sprache", "/hilfe/sprache-tonspur"],
    ["englisch statt deutsch", "/hilfe/sprache-tonspur"],
    ["nur englisch", "/hilfe/sprache-tonspur"],
    ["firestick", "/geraete/android-tv"],
    ["fire tv", "/geraete/android-tv"],
    ["firetv", "/geraete/android-tv"],
    ["chromecast", "/geraete/android-tv"],
    ["ps5", "/geraete/playstation"],
    ["konto", "/hilfe/plex-konto-abo"],
    ["einladung", "/hilfe/einladung-annehmen"],
    ["iphone", "/geraete/iphone-ipad"],
    ["browser", "/geraete/rechner"],
    ["pc", "/geraete/rechner"],
    ["atmos", "/hilfe/surround-ton"],
    ["dolby vision", "/hilfe/4k-hdr"],
    ["plex pass", "/hilfe/plex-konto-abo"],
    ["schwarzer bildschirm", "/hilfe/tv-ladekreis"],
  ])("%s", (q, href) => expect(top(q)).toBe(href));

  it("seerr", () => expect(hrefs("seerr")).toContain("/hilfe/seerr-wuenschen"));
  it("wünschen und wuenschen", () => {
    for (const q of ["wünschen", "wuenschen"]) expect(hrefs(q)).toContain("/hilfe/seerr-wuenschen");
  });
  it("privatsphaere: Hilfe und Anleitung", () => expect(hrefs("privatsphaere")).toEqual(expect.arrayContaining(["/hilfe/privatsphaere", "/geraete/privatsphaere"])));
  it("audio", () => expect(hrefs("audio", 5)).toContain("/hilfe/ton-probleme"));
  it("film fehlt → Wunsch kommt nicht an", () => expect(hrefs("film fehlt")).toContain("/hilfe/wunsch-kommt-nicht-an"));
  it("hängt", () => expect(hrefs("hängt", 4)).toEqual(expect.arrayContaining(["/hilfe/film-ruckelt", "/hilfe/tv-ladekreis"])));
  it("lädt ewig", () => expect(hrefs("lädt ewig")).toEqual(expect.arrayContaining(["/hilfe/film-startet-nicht", "/hilfe/film-ruckelt"])));
  it("wunsch", () => expect(hrefs("wunsch")).toContain("/hilfe/seerr-wuenschen"));
  it("fernseher", () => expect(hrefs("fernseher", 5)).toEqual(expect.arrayContaining(["/geraete/samsung", "/geraete/lg"])));
  it("handy", () => expect(hrefs("handy", 4)).toEqual(expect.arrayContaining(["/geraete/android", "/geraete/iphone-ipad"])));
  it("4k ruckelt: die Seite zu Ruckeln zuerst", () => expect(top("4k ruckelt")).toBe("/hilfe/film-ruckelt"));
  it("passt nichts zu allen Wörtern, zählen Teile: samsung hallowelt", () => expect(top("samsung hallowelt")).toBe("/geraete/samsung"));
});

describe("Englische Plex-Begriffe", () => {
  it.each([
    ["transcode", "/hilfe/direct-play"],
    ["transcoding", "/hilfe/direct-play"],
    ["direct play", "/hilfe/direct-play"],
    ["directplay", "/hilfe/direct-play"],
    ["subtitles", "/hilfe/untertitel"],
    ["subtitle", "/hilfe/untertitel"],
  ])("%s", (q, href) => expect(top(q)).toBe(href));
  it("quality", () => expect(hrefs("quality")).toContain("/hilfe/bild-unscharf"));
});

describe("Teilwörter, Umlaute und Schreibweisen", () => {
  it.each([
    ["unterti", "/hilfe/untertitel"],
    ["ruck", "/hilfe/film-ruckelt"],
    ["laedt", "/hilfe/film-ruckelt"],
    ["weißer schirm", "/hilfe/tv-ladekreis"],
    ["weisser schirm", "/hilfe/tv-ladekreis"],
    ["SAMSUNG", "/geraete/samsung"],
    ["  samsung  ", "/geraete/samsung"],
    ["server-fehlt", "/hilfe/server-fehlt-in-app"],
  ])("%s", (q, href) => expect(top(q)).toBe(href));
});

describe("Mehrwortanfragen in beliebiger Reihenfolge", () => {
  it("Ladekreis Fernseher", () => {
    expect(top("ladekreis fernseher")).toBe("/hilfe/tv-ladekreis");
    expect(top("fernseher ladekreis")).toBe("/hilfe/tv-ladekreis");
  });
  it("leise Ton", () => expect(top("leise ton")).toBe(top("ton leise")));
  it("Samsung Fernseher", () => expect(top("fernseher samsung")).toBe("/geraete/samsung"));
  it("Füllwörter stören nicht", () => expect(top("mein film ruckelt")).toBe("/hilfe/film-ruckelt"));
});

describe("Datenschutz: ausgeloggt keine geschützten Inhalte", () => {
  it.each(["experimentell", "anime", "dokumentationen", "konzerte", "remux"])("%s findet nichts", (q) => expect(suche(q, AUS)).toEqual([]));
  it("angemeldet mit Freigabe schon", () => {
    const z = { merkmale: ["experimentell" as const], standard: false, namen: ["Filme - Archiv"] };
    expect(suche("experimentell", [...grundIndex(DE, z), ...hilfeIndex(DE, z)]).length).toBeGreaterThan(0);
  });
});

describe("Unsinn und leere Eingabe", () => {
  it.each(["xyzq", "asdfgh", "qqqqqq", "!!!"])("%s", (q) => expect(suche(q, AUS)).toEqual([]));
  it("leer: erste Einträge", () => expect(suche("", AUS).length).toBeGreaterThan(0));
});

describe("Häufig gesucht", () => {
  const h = haeufig(AUS);
  it("Probleme zuerst, dann Geräte, in fester Reihenfolge", () => {
    expect(h.length).toBeGreaterThanOrEqual(6);
    expect(h.length).toBeLessThanOrEqual(10);
    expect(h.map((x) => x.href.split("/")[1])).toEqual([...h.map((x) => x.href.split("/")[1])].sort((a, b) => (a === "hilfe" ? -1 : b === "hilfe" ? 1 : 0)));
    expect(h[0].href).toMatch(/^\/hilfe\//);
    expect(haeufig(AUS).map((x) => x.href)).toEqual(h.map((x) => x.href));
  });
  it("nur öffentliche Seiten, keine doppelten", () => {
    expect(new Set(h.map((x) => x.href)).size).toBe(h.length);
    expect(JSON.stringify(h)).not.toMatch(/experimentell|anime/i);
  });
  it("jeder Vorschlag findet sich selbst über seinen Titel", () => {
    for (const x of h) expect(suche(x.t, AUS, 3).map((y) => y.href)).toContain(x.href);
  });
});

describe("Hervorhebung", () => {
  const text = (s: ReturnType<typeof markiere>) => s.map(([t]) => t).join("");
  it("markiert Treffer, ändert den Text nicht", () => {
    const s = markiere("Film ruckelt oder lädt lange", "ruckel");
    expect(text(s)).toBe("Film ruckelt oder lädt lange");
    expect(s.filter(([, m]) => m).map(([t]) => t)).toEqual(["ruckel"]);
  });
  it("auch über Umlaute und Groß/Klein", () => {
    expect(markiere("Privatsphäre in Plex", "PRIVATSPHAERE").filter(([, m]) => m).map(([t]) => t)).toEqual(["Privatsphäre"]);
    expect(markiere("Lädt lange", "laedt").filter(([, m]) => m).map(([t]) => t)).toEqual(["Lädt"]);
  });
  it("kein Treffer: alles unmarkiert", () => expect(markiere("Samsung", "xyz")).toEqual([["Samsung", false]]));
  it("leere Anfrage", () => expect(markiere("Samsung", "")).toEqual([["Samsung", false]]));
});
