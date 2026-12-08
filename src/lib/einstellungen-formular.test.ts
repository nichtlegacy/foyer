import { describe, expect, it } from "vitest";
import type { BibliothekYaml } from "./bibliotheken";
import {
  adresseFalsch, allgemeinEntsprichtYaml, allgemeinEntwurf, allgemeinUngueltig, allgemeinWerte, bibEntwurf, bibUngueltig, bibWerte, geaendert, hinweiseEntwurf, hinweiseUngueltig, hinweiseWerte, liveWerte,
  nachSpeichern, nachZuruecksetzen, pfadFehler, sammlungenEntsprichtYaml, sammlungenEntwurf, sammlungenWerte, serverSchluessel, uebernimmStand, unbekannteTitel, verwirfEntwurf, type Abgleich, type PlexBibliothek,
} from "./einstellungen-formular";

const y = (name: string, o: Partial<BibliothekYaml> = {}): BibliothekYaml => ({ name, standard: false, merkmale: [], ausblenden: false, ...o });
const plex: PlexBibliothek[] = [
  { id: 1, name: "Filme", typ: "movie", anzahl: 10 },
  { id: 2, name: "Serien", typ: "show", anzahl: 5 },
  { id: 3, name: "Musik", typ: "artist", anzahl: null },
];

describe("pfadFehler", () => {
  it("schneidet die Vorsilbe des Abschnitts ab und lässt andere Abschnitte weg", () => {
    expect([...pfadFehler(["bibliotheken.0.bis", "bibliotheken.2.kurz", "hinweise.start"], "bibliotheken")]).toEqual(["0.bis", "2.kurz"]);
    expect([...pfadFehler(["hinweise.start"], "hinweise")]).toEqual(["start"]);
  });
  it("der ganze Abschnitt (zu groß) ist der leere Pfad, allgemein kennt auch Pfade ohne Vorsilbe", () => {
    expect(pfadFehler(["sammlungen"], "sammlungen").has("")).toBe(true);
    expect([...pfadFehler(["name", "akzent"], "allgemein")]).toEqual(["name", "akzent"]);
    expect(pfadFehler(["name"], "hinweise").size).toBe(0);
    expect(pfadFehler(undefined, "zuletzt").size).toBe(0);
  });
});

describe("Allgemein", () => {
  const ohne = { name: "Foyer", akzent: "" };
  const mitFarbe = { name: "Foyer", akzent: "#336699" };
  it("leerer Akzent wird als null gesendet (ausdrücklich Standardfarbe), sonst normalisiert", () => {
    expect(allgemeinWerte({ name: " Mein Plex ", akzent: "" }, mitFarbe)).toEqual({ name: "Mein Plex", akzent: null });
    expect(allgemeinWerte({ name: "", akzent: "E5A00D" }, ohne)).toEqual({ akzent: "#e5a00d" });
    expect(allgemeinWerte({ name: "", akzent: "#fa0" }, ohne).akzent).toBe("#ffaa00");
  });
  it("gespeichert wird nur, was von foyer.yaml abweicht: ein gleiches Feld bleibt weg und folgt späteren Änderungen dort", () => {
    // nur der Name geändert: die Farbe aus foyer.yaml wird nicht mitgespeichert
    expect(allgemeinWerte({ name: "Mein Plex", akzent: "#336699" }, mitFarbe)).toEqual({ name: "Mein Plex" });
    expect(allgemeinWerte({ name: "Mein Plex", akzent: "369" }, mitFarbe)).toEqual({ name: "Mein Plex" });
    expect(allgemeinWerte({ name: "Mein Plex", akzent: "" }, ohne)).toEqual({ name: "Mein Plex" });
    // nur die Farbe geändert: der Name aus foyer.yaml wird nicht mitgespeichert, ein leerer auch nicht
    expect(allgemeinWerte({ name: " Foyer ", akzent: "#112233" }, mitFarbe)).toEqual({ akzent: "#112233" });
    expect(allgemeinWerte({ name: "", akzent: "" }, ohne)).toEqual({});
    expect(allgemeinEntsprichtYaml({ name: "", akzent: "#369" }, mitFarbe)).toBe(true);
    expect(allgemeinEntsprichtYaml({ name: "", akzent: "" }, mitFarbe)).toBe(false);
  });
  it("Entwurf aus Werten: kein Akzent = leeres Feld, ungültig und zu langer Name werden erkannt", () => {
    expect(allgemeinEntwurf({ name: "X", akzent: null })).toEqual({ name: "X", akzent: "" });
    expect(allgemeinUngueltig({ name: "", akzent: "#12" })).toBe(true);
    expect(allgemeinUngueltig({ name: "x".repeat(61), akzent: "" })).toBe(true);
    expect(allgemeinUngueltig({ name: "x".repeat(60), akzent: "#e5a00d" })).toBe(false);
  });
});

describe("allgemeinEntsprichtYaml", () => {
  const yaml = { name: "Mein Plex", akzent: "" };
  it("leere oder gleiche Felder sagen dasselbe wie foyer.yaml", () => {
    expect(allgemeinEntsprichtYaml({ name: "", akzent: "" }, yaml)).toBe(true);
    expect(allgemeinEntsprichtYaml({ name: " Mein Plex ", akzent: "" }, yaml)).toBe(true);
    expect(allgemeinEntsprichtYaml({ name: "Anders", akzent: "" }, yaml)).toBe(false);
    expect(allgemeinEntsprichtYaml({ name: "", akzent: "#3a86ff" }, yaml)).toBe(false);
  });
  it("mit Akzent in foyer.yaml: leer heißt Standardfarbe und ist etwas anderes, dieselbe Farbe in anderer Schreibweise nicht", () => {
    const y = { name: "X", akzent: "#3a86ff" };
    expect(allgemeinEntsprichtYaml({ name: "X", akzent: "" }, y)).toBe(false);
    expect(allgemeinEntsprichtYaml({ name: "X", akzent: "3A86FF" }, y)).toBe(true);
  });
});

describe("Gerade läuft", () => {
  it("beide Schalter in fester Reihenfolge: gleicher Stand wie foyer.yaml ergibt gleichen Text, egal wie das Objekt entstand", () => {
    const yaml = { anzeigen: true, alleStreams: false };
    expect(JSON.stringify(liveWerte({ alleStreams: false, anzeigen: true }))).toBe(JSON.stringify(yaml));
    expect(liveWerte({ ...yaml, anzeigen: false })).toEqual({ anzeigen: false, alleStreams: false });
    // alleStreams bleibt gespeichert, auch wenn die Anzeige aus ist: es wirkt erst wieder mit eingeschalteter Anzeige
    expect(liveWerte({ anzeigen: false, alleStreams: true })).toEqual({ anzeigen: false, alleStreams: true });
    expect(geaendert({ basis: liveWerte(yaml), entwurf: liveWerte({ alleStreams: false, anzeigen: true }) })).toBe(false);
    expect(geaendert({ basis: liveWerte(yaml), entwurf: liveWerte({ ...yaml, alleStreams: true }) })).toBe(true);
  });
});

describe("Hinweise", () => {
  it("sendet nur gefüllte Orte", () => {
    const e = hinweiseEntwurf({ start: "Hallo" });
    expect(e).toEqual({ start: "Hallo", bibliothek: "", wuensche: "", hilfe: "" });
    expect(hinweiseWerte({ ...e, hilfe: "   " })).toEqual({ start: "Hallo" });
    // wie der Server: Leerraum am Rand zählt nicht, „Hallo “ ist dasselbe wie „Hallo“ aus foyer.yaml
    expect(hinweiseWerte({ ...e, start: " Hallo \n" })).toEqual(hinweiseWerte({ ...e, start: "Hallo" }));
    expect(hinweiseUngueltig({ ...e, start: "x".repeat(1001) })).toBe(true);
  });
});

describe("Bibliotheken", () => {
  it("Reihenfolge: erst die Liste aus der Konfiguration, dann der Rest in Plex-Reihenfolge; Einträge ohne Plex getrennt", () => {
    const e = bibEntwurf([y("Serien"), y("Weg"), y("Musik")], plex);
    expect(e.liste.map((b) => b.name)).toEqual(["Serien", "Musik", "Filme"]);
    expect(e.fehlend.map((b) => b.name)).toEqual(["Weg"]);
    expect(e.fehlend[0].typ).toBeNull();
  });
  it("Standardwerte: Film und Serie im Karussell und in Zuletzt, Musik nie", () => {
    const e = bibEntwurf([], plex);
    expect(e.liste.map((b) => [b.karussell, b.zuletzt, b.sichtbar])).toEqual([[true, true, true], [true, true, true], [false, false, true]]);
  });
  it("Speichern ersetzt die ganze Liste in der Reihenfolge der Oberfläche; Standardwerte bleiben ungesetzt", () => {
    const e = bibEntwurf([y("Serien", { kurz: "Alles", bis: 2160, merkmale: ["4k"], standard: true }), y("Weg", { ausblenden: true })], plex);
    e.liste[1].karussell = false; // Filme
    e.liste[2].karussell = true; // Musik: bleibt ohne Angabe
    expect(bibWerte(e)).toEqual([
      { name: "Serien", kurz: "Alles", bis: 2160, standard: true, merkmale: ["4k"], ausblenden: false },
      { name: "Filme", standard: false, karussell: false, merkmale: [], ausblenden: false },
      { name: "Musik", standard: false, merkmale: [], ausblenden: false },
      { name: "Weg", standard: false, merkmale: [], ausblenden: true },
    ]);
  });
  it("Ausblenden, Auflösung und Qualität für Musik werden nicht gesendet, Merkmale in fester Reihenfolge", () => {
    const e = bibEntwurf([y("Musik", { bis: 1080, qualitaet: "x", merkmale: ["experimentell", "4k"] })], plex);
    expect(bibWerte(e)[0]).toEqual({ name: "Musik", standard: false, merkmale: ["4k", "experimentell"], ausblenden: false });
  });
  it("zu lange Texte machen den Entwurf ungültig", () => {
    const e = bibEntwurf([], plex);
    expect(bibUngueltig(e)).toBe(false);
    e.liste[0].kurz = "x".repeat(201);
    expect(bibUngueltig(e)).toBe(true);
  });
});

describe("Sammlungen", () => {
  const titel = ["Krimi", "Café Royal"];
  it("bildet gespeicherte Titel auf Plex-Titel ab (Schreibweise egal), behält Unbekanntes und zählt Doppelte einmal", () => {
    const a = sammlungenEntwurf({ ausblenden: ["krimi", "KRIMI", "Weg"], oben: ["café royal"] }, titel);
    expect(a).toEqual({ ausblenden: ["Krimi", "Weg"], oben: ["Café Royal"] });
    expect(sammlungenWerte(a)).toEqual({ ausblenden: ["Krimi", "Weg"], oben: ["Café Royal"] });
    expect(unbekannteTitel(a, titel)).toBe(1);
  });
  it("Abgleich mit foyer.yaml: die Reihenfolge der ausgeblendeten Titel zählt nicht (aus- und wieder einblenden ändert sie), die der angepinnten schon", () => {
    const yaml = { ausblenden: ["A", "B"], oben: ["P", "Q"] };
    expect(sammlungenEntsprichtYaml({ ausblenden: ["B", "A"], oben: ["P", "Q"] }, yaml)).toBe(true);
    expect(sammlungenEntsprichtYaml({ ausblenden: ["A", "B"], oben: ["Q", "P"] }, yaml)).toBe(false);
    expect(sammlungenEntsprichtYaml({ ausblenden: ["A"], oben: ["P", "Q"] }, yaml)).toBe(false);
    expect(sammlungenEntsprichtYaml({ ausblenden: ["A", "B", "C"], oben: ["P", "Q"] }, yaml)).toBe(false);
    // Schreibweise egal, auch bei Titeln, die es in Plex nicht gibt
    expect(sammlungenEntsprichtYaml({ ausblenden: ["b", "a"], oben: ["p", "Q"] }, yaml)).toBe(true);
  });
  it("ein Titel in beiden Listen (von Hand in foyer.yaml) ist nur ausgeblendet: Pin lösen kann ihn nicht zeigen", () => {
    const a = sammlungenEntwurf({ ausblenden: ["Krimi"], oben: ["krimi", "Café Royal"] }, titel);
    expect(a).toEqual({ ausblenden: ["Krimi"], oben: ["Café Royal"] });
  });
});

describe("Abgleich mit dem Stand des Servers", () => {
  const neu = (basis: string, rev = 1): Abgleich<string> => ({ basis, entwurf: basis, rev, schluessel: serverSchluessel(rev, basis) });
  it("ohne Änderungen übernimmt der Entwurf den neuen Stand samt Revision", () => {
    const a = uebernimmStand(neu("a"), 2, "b");
    expect(a).toMatchObject({ basis: "b", entwurf: "b", rev: 2 });
  });
  it("mit ungespeicherten Änderungen bleibt der Entwurf und die alte Revision (Speichern gibt einen Konflikt)", () => {
    const a = uebernimmStand({ ...neu("a"), entwurf: "mein Text" }, 2, "b");
    expect(a).toMatchObject({ basis: "b", entwurf: "mein Text", rev: 1 });
    expect(geaendert(a)).toBe(true);
  });
  it("Stand des Servers übernehmen nach einem Konflikt verwirft den Entwurf dieser Karte, auch wenn die Props schon der neue Stand sind", () => {
    // Zwei Tabs: Die Props sind durch einen Refresh schon bei rev 2, der Entwurf hängt mit Änderungen noch an rev 1
    const haengt = uebernimmStand({ ...neu("a"), entwurf: "mein Text" }, 2, "b");
    expect(haengt).toMatchObject({ entwurf: "mein Text", rev: 1 });
    const a = verwirfEntwurf(2, "b");
    expect(a).toMatchObject({ basis: "b", entwurf: "b", rev: 2 });
    expect(geaendert(a)).toBe(false);
    // Der folgende Refresh mit denselben Props ändert nichts mehr, ein neuerer Stand wird übernommen
    expect(uebernimmStand(a, 2, "b")).toBe(a);
    expect(uebernimmStand(a, 3, "c")).toMatchObject({ basis: "c", entwurf: "c", rev: 3 });
  });
  it("Entwurf gleich dem neuen Stand (dieselbe Änderung kam aus einem anderen Tab): nichts Ungespeichertes, die neue Revision gilt", () => {
    const a = uebernimmStand({ ...neu("a"), entwurf: "b" }, 2, "b");
    expect(a).toMatchObject({ basis: "b", entwurf: "b", rev: 2 });
    expect(geaendert(a)).toBe(false);
  });
  it("gleiche Props ändern nichts (neue Objekte mit gleichem Inhalt, Fokus und Entwurf bleiben)", () => {
    const a = { ...neu("a"), entwurf: "x" };
    expect(uebernimmStand(a, 1, "a")).toBe(a);
  });
  it("nach dem Speichern ist der gesendete Entwurf der Stand; das Echo des Servers übernimmt dessen Form", () => {
    let a: Abgleich<string> = { ...neu("alt"), entwurf: "neu " };
    a = nachSpeichern(a, "neu ", 2);
    expect(geaendert(a)).toBe(false);
    a = uebernimmStand(a, 2, "neu");
    expect(a).toMatchObject({ basis: "neu", entwurf: "neu", rev: 2 });
  });
  it("Änderungen während des Speicherns bleiben Entwurf, das Echo überschreibt sie nicht", () => {
    let a: Abgleich<string> = { ...neu("alt"), entwurf: "neu" };
    a = nachSpeichern(a, "neu", 2);
    a = { ...a, entwurf: "neu und mehr" };
    a = uebernimmStand(a, 2, "neu");
    expect(a).toMatchObject({ entwurf: "neu und mehr", rev: 2 });
    expect(geaendert(a)).toBe(true);
  });
  it("Zurücksetzen verwirft den Entwurf und setzt den Stand aus foyer.yaml", () => {
    const a = nachZuruecksetzen({ ...neu("a"), entwurf: "x" }, "yaml", 3);
    expect(a).toMatchObject({ basis: "yaml", entwurf: "yaml", rev: 3 });
  });
});

describe("adresseFalsch", () => {
  it("nur wenn beide Adressen bekannt sind und sich unterscheiden", () => {
    expect(adresseFalsch("https://foyer.example.com", "https://foyer.example.com")).toBe(false);
    expect(adresseFalsch("https://foyer.example.com", "http://192.168.1.5:3310")).toBe(true);
    expect(adresseFalsch(null, "http://localhost:3385")).toBe(false);
    expect(adresseFalsch("https://foyer.example.com", null)).toBe(false);
  });
});
