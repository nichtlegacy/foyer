import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { InstanzError, ladeInstanz, parseInstanz } from "./instanz";

const ordner = mkdtempSync(join(tmpdir(), "foyer-instanz-"));
afterAll(() => rmSync(ordner, { recursive: true, force: true }));
const datei = (name: string, inhalt: string) => {
  const pfad = join(ordner, name);
  writeFileSync(pfad, inhalt);
  return pfad;
};

const GUELTIG = `
name: Mein Plex
plexWebUrl: https://plex.example.com/web/index.html
seerr:
  url: https://wuensche.example.com
  ordner:
    /data/Filme: Filme
  standard:
    filme: Filme
    serien: Serien
kuma:
  statusseite: https://status.example.com
  dienste:
    - { id: 23, name: Plex, beschreibung: Filme und Serien, url: https://app.plex.tv, zeichen: plex }
bibliotheken:
  - name: Filme
    kurz: Alles
    bis: 2160
    standard: true
    merkmale: [4k]
  - name: YouTube
    ausblenden: true
live:
  alleStreams: true
`;

function meldung(quelle: string): string {
  try {
    parseInstanz(quelle);
  } catch (e) {
    expect(e).toBeInstanceOf(InstanzError);
    return (e as Error).message;
  }
  return "";
}

describe("foyer.yaml", () => {
  it("gültige Datei: alle Felder, Standards für Fehlendes", () => {
    const i = ladeInstanz(datei("gueltig.yaml", GUELTIG));
    expect(i.name).toBe("Mein Plex");
    expect(i.seerr.ordner).toEqual({ "/data/Filme": "Filme" });
    expect(i.seerr.standard).toEqual({ filme: "Filme", serien: "Serien" });
    expect(i.kuma.dienste).toEqual([{ id: "23", name: "Plex", beschreibung: "Filme und Serien", url: "https://app.plex.tv", zeichen: "plex" }]);
    expect(i.bibliotheken[0]).toMatchObject({ name: "Filme", bis: 2160, standard: true, merkmale: ["4k"], ausblenden: false });
    expect(i.bibliotheken[1]).toMatchObject({ name: "YouTube", ausblenden: true, standard: false, merkmale: [] });
    expect(i.live.alleStreams).toBe(true);
  });
  it("live: anzeigen (Standard true) und alleStreams (Standard false) sind unabhängig; Teilangaben ergänzen den Standard, andere Werte sind Fehler ohne Wert", () => {
    expect(parseInstanz("").live).toEqual({ anzeigen: true, alleStreams: false });
    expect(parseInstanz("live: {}").live).toEqual({ anzeigen: true, alleStreams: false });
    expect(parseInstanz("live: { anzeigen: false }").live).toEqual({ anzeigen: false, alleStreams: false });
    expect(parseInstanz("live: { alleStreams: true }").live).toEqual({ anzeigen: true, alleStreams: true });
    expect(parseInstanz("live: { anzeigen: false, alleStreams: true }").live).toEqual({ anzeigen: false, alleStreams: true });
    expect(meldung("live: { anzeigen: geheim }")).toBe("foyer.yaml invalid: live.anzeigen");
    expect(meldung("live: { anzeigen: true, extra: 1 }")).toBe("foyer.yaml invalid: live");
  });
  it("zuletzt: Standard bibliotheken, gemischt und Auswahl je Bibliothek werden gelesen, andere Werte sind Fehler ohne Wert", () => {
    expect(ladeInstanz(join(ordner, "gibt-es-nicht.yaml")).zuletzt).toEqual({ modus: "bibliotheken" });
    const i = parseInstanz("zuletzt: { modus: gemischt }\nbibliotheken:\n  - { name: Filme, zuletzt: false }\n  - { name: Serien }\n");
    expect(i.zuletzt.modus).toBe("gemischt");
    expect(i.bibliotheken.map((b) => b.zuletzt)).toEqual([false, undefined]);
    expect(meldung("zuletzt: { modus: geheim }")).toBe("foyer.yaml invalid: zuletzt.modus");
    expect(meldung("zuletzt: { modus: gemischt, extra: 1 }")).toBe("foyer.yaml invalid: zuletzt");
    expect(meldung("bibliotheken:\n  - { name: Filme, zuletzt: geheim }")).toBe("foyer.yaml invalid: bibliotheken.0.zuletzt");
  });
  it("fehlende Datei: Standards", () => {
    const i = ladeInstanz(join(ordner, "gibt-es-nicht.yaml"));
    expect(i).toMatchObject({ name: "Foyer", plexWebUrl: "https://app.plex.tv", bibliotheken: [], live: { anzeigen: true, alleStreams: false }, seerr: { ordner: {}, standard: {} }, kuma: { dienste: [] } });
  });
  it("leere Datei: Standards", () => {
    expect(ladeInstanz(datei("leer.yaml", "# nur ein Kommentar\n")).name).toBe("Foyer");
  });
  it("ungültige Datei: Fehler nennt nur Pfade", () => {
    const m = meldung(`
name: ""
plexWebUrl: "javascript:geheim()"
seerr: { url: "ftp://geheim.example" }
bibliotheken:
  - { name: Filme, bis: 720 }
  - { name: Serien, merkmale: [geheimes-merkmal] }
live: { alleStreams: "geheim" }
`);
    for (const pfad of ["name", "plexWebUrl", "seerr.url", "bibliotheken.0.bis", "bibliotheken.1.merkmale.0", "live.alleStreams"]) expect(m, pfad).toContain(pfad);
    expect(m).not.toMatch(/geheim|720|ftp:|javascript/);
  });
  it("unbekannte Schlüssel sind Fehler, ohne den Schlüsselnamen", () => {
    const m = meldung("name: X\ngeheimerschluessel: 1\nseerr:\n  ordner:\n    /data/geheim: 5\n");
    expect(m).toContain("(root)");
    expect(m).toContain("seerr.ordner");
    expect(m).not.toContain("geheim");
  });
  it("seerr.standard: nur filme und serien, als Text; Fehler ohne Werte", () => {
    expect(ladeInstanz(datei("standard.yaml", "seerr: { standard: { serien: Serien } }")).seerr.standard).toEqual({ serien: "Serien" });
    const m = meldung("seerr: { standard: { filme: '', animation: Geheim } }");
    expect(m).toContain("seerr.standard");
    expect(m).not.toMatch(/Geheim|animation/);
  });
  it("URLs nur http(s)", () => {
    expect(meldung("kuma: { dienste: [ { id: 1, name: A, url: 'file:///etc/passwd' } ] }")).toContain("kuma.dienste.0.url");
    expect(meldung("plexWebUrl: mailto:a@b.c")).toContain("plexWebUrl");
  });
  it("Benutzerinfo in allen sichtbaren URLs: Fehler nennt nur den Pfad", () => {
    const url = "https://beispiel:passwort@quelle.test";
    const m = meldung(`plexWebUrl: ${url}\nseerr: { url: "${url}" }\nkuma: { statusseite: "${url}", dienste: [{ id: 1, name: A, url: "${url}" }] }`);
    expect(m).toBe("foyer.yaml invalid: plexWebUrl, seerr.url, kuma.statusseite, kuma.dienste.0.url");
  });
  it("Akzentfarbe: nur #rrggbb, Fehler nennt nur den Pfad", () => {
    expect(parseInstanz("akzent: '#3A86FF'").akzent).toBe("#3a86ff");
    expect(parseInstanz("").akzent).toBeUndefined();
    for (const v of ["#fff", "3a86ff", "'#3a86ffaa'", "red", "'#3a86ff; background: url(x)'", "'#gggggg'"]) {
      expect(meldung(`akzent: ${v}`), v).toBe("foyer.yaml invalid: akzent");
    }
  });
  it("Hinweise: feste Orte, begrenzte Länge, Fehler ohne Text", () => {
    const i = parseInstanz("hinweise:\n  wuensche: |\n    Erste Regel.\n\n    Zweite Regel.\n  start: Hallo");
    expect(i.hinweise.wuensche).toBe("Erste Regel.\n\nZweite Regel.");
    expect(i.hinweise.start).toBe("Hallo");
    expect(parseInstanz("").hinweise).toEqual({});
    expect(meldung("hinweise: { gibtsnicht: Geheimtext }")).toBe("foyer.yaml invalid: hinweise");
    expect(meldung(`hinweise: { hilfe: "${"x".repeat(1001)}" }`)).toBe("foyer.yaml invalid: hinweise.hilfe");
    expect(meldung("hinweise: { start: '  ' }")).toBe("foyer.yaml invalid: hinweise.start");
  });
  it("Sammlungen ausblenden: Liste von Titeln", () => {
    expect(parseInstanz("").sammlungen.ausblenden).toEqual([]);
    expect(parseInstanz("sammlungen: { ausblenden: [1080p Movies, 4K] }").sammlungen.ausblenden).toEqual(["1080p Movies", "4K"]);
    expect(meldung("sammlungen: { ausblenden: [Geheim, 5] }")).toBe("foyer.yaml invalid: sammlungen.ausblenden.1");
  });
  it("kaputtes YAML: nur die Zeile, nie der Inhalt", () => {
    const m = meldung("name: geheim\n  falsch: [\n");
    expect(m).toMatch(/not valid YAML/);
    expect(m).not.toContain("geheim");
  });
  it("unaufgelöster YAML-Alias: InstanzError ohne Aliasnamen", () => {
    const m = meldung("name: *geheimerAlias");
    expect(m).toContain("foyer.yaml");
    expect(m).not.toContain("geheimerAlias");
  });
  it("doppelte Bibliotheksnamen und Monitor-IDs: Pfade ohne Werte", () => {
    expect(meldung(`
bibliotheken:
  - { name: Privat }
  - { name: " Privat " }
kuma:
  dienste:
    - { id: 4321, name: A }
    - { id: "4321", name: B }
`)).toBe("foyer.yaml invalid: bibliotheken.1.name, kuma.dienste.1.id");
  });
  it("Datei, die keine Datei ist: Fehler ohne Pfad", () => {
    expect(() => ladeInstanz(ordner)).toThrow("foyer.yaml is not readable");
  });
});

describe("foyer.example.yaml", () => {
  it("ist gültig und zeigt die Bibliotheks-Felder", () => {
    const i = ladeInstanz(join(process.cwd(), "foyer.example.yaml"));
    expect(i.bibliotheken.some((b) => b.merkmale.includes("4k"))).toBe(true);
    expect(i.bibliotheken.some((b) => b.merkmale.includes("anime") && b.karussell === false)).toBe(true);
    expect(i.bibliotheken.some((b) => b.ausblenden)).toBe(true);
    expect(i.bibliotheken.some((b) => b.zuletzt === false)).toBe(true);
    expect(i.zuletzt.modus).toBe("bibliotheken");
  });
  it("hält die Betreiber-Optionen (Akzent, Hinweise, ausgeblendete Sammlungen) auskommentiert, und sie sind gültig, sobald man sie einkommentiert", () => {
    const text = readFileSync(join(process.cwd(), "foyer.example.yaml"), "utf8");
    const standard = ladeInstanz(join(process.cwd(), "foyer.example.yaml"));
    expect(standard.akzent).toBeUndefined();
    expect(Object.keys(standard.hinweise)).toEqual([]);
    expect(standard.sammlungen.ausblenden).toEqual([]);
    // Block einkommentieren: ab `# akzent:` / `# hinweise:` / `# sammlungen:` bis zur ersten Zeile ohne eingerückten Kommentar
    let imBlock = false;
    const an = text
      .split("\n")
      .map((z) => {
        if (/^# (akzent|hinweise|sammlungen):/.test(z)) imBlock = true;
        else if (!/^#( {2,}|$)/.test(z)) imBlock = false;
        return imBlock ? z.replace(/^# ?/, "") : z;
      })
      .join("\n");
    const i = parseInstanz(an);
    expect(i.akzent).toMatch(/^#[0-9a-f]{6}$/);
    expect(Object.keys(i.hinweise).length).toBeGreaterThan(0);
    expect(i.sammlungen.ausblenden.length).toBeGreaterThan(0);
  });
  it("zeigt Zielordner und Standard für Seerr", () => {
    const i = ladeInstanz(join(process.cwd(), "foyer.example.yaml"));
    expect(Object.keys(i.seerr.ordner).length).toBeGreaterThan(0);
    expect(i.seerr.standard).toEqual({ filme: "Movies", serien: "Series" });
    // jeder Titel, auf den Zielordner und Standard zeigen, ist im Beispiel auch als Bibliothek beschrieben
    const titel = new Set(i.bibliotheken.map((b) => b.name));
    for (const t of [...Object.values(i.seerr.ordner), i.seerr.standard.filme!, i.seerr.standard.serien!]) expect(titel.has(t), t).toBe(true);
  });
});
