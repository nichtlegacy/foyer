import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import type { Roh } from "@/lib/sammlungen";
import { parseInstanz } from "./instanz";
import { SCHEMA_STAND } from "./nutzer";

/** `einstellungenDaten` und `einstellungenStand`: was die Admin-Seite sieht (alle Bibliotheken, eindeutige Sammlungen, YAML ohne Zugänge) */
let quelleOk = true;
let plexAntwortet = true;
const roh = (titel: string, bibliothek: string, anzahl: number): Roh => ({ ratingKey: `${bibliothek}${titel}`, titel, sortTitel: titel, anzahl, typ: "movie", bibliothek });
const SEK = [{ id: 1, name: "Filme", typ: "movie" }, { id: 2, name: "Serien", typ: "show" }, { id: 3, name: "Musik", typ: "artist" }, { id: 4, name: "Clips", typ: "show" }];
vi.mock("./plex", () => ({
  freigabenStreng: async () => ({ ok: true, data: { adminId: 1 } }),
  freigaben: async () => ({ ok: true, data: { adminId: 1, nutzer: {}, filter: {} }, stand: "x" }),
  // der übliche Stand (bis 1 h alt) ist auch bei einem Ausfall noch da, während der Erneuerung im Hintergrund sogar als ok (cache.ts)
  sektionen: async () => ({ ok: true, data: SEK, stand: "x" }),
  sektionenFrisch: async () => (plexAntwortet ? { ok: true, data: SEK, stand: "x" } : { ok: false, fehler: "Plex antwortet nicht" }),
  sammlungenVon: async (l: { id: number; name: string }) =>
    quelleOk || l.id !== 4
      ? { ok: true, data: l.id === 1 ? [roh("Zebra", "Filme", 3), roh("alpha", "Filme", 2), roh("Top 10", "Filme", 1)] : [roh("ALPHA", "Serien", 5), roh("Top 2", "Serien", 4)], stand: "x" }
      : { ok: false, fehler: "Plex antwortet nicht" },
}));
vi.mock("./tautulli", () => ({ bibliothekZahlen: async () => ({ ok: true, data: { 1: { anzahl: 100, kinder: null }, 2: { anzahl: 20, kinder: 400 } }, stand: "x" }) }));

const ordner = mkdtempSync(join(tmpdir(), "foyer-daten-"));
let n = 0;
const { einstellungenDaten, einstellungenStand, yamlText } = await import("./einstellungen");
const { _resetInstanz } = await import("./instanz");
const { schliesseNutzerDb } = await import("./nutzer");
const admin = { plexId: 1, admin: true };

beforeEach(() => {
  vi.stubEnv("FOYER_DB_PATH", join(ordner, `t${n++}`, "guide.db"));
  vi.stubEnv("FOYER_CONFIG", join(ordner, "foyer.yaml"));
  vi.stubEnv("FOYER_DATA", "");
  vi.stubEnv("PLEX_TOKEN", "geheimer-token");
  writeFileSync(join(ordner, "foyer.yaml"), "name: Mein Plex\nplexWebUrl: https://plex.example.com\nbibliotheken: [{ name: Clips, ausblenden: true }, { name: Filme, merkmale: [4k], standard: true }]\nlive: { alleStreams: true }\n");
  _resetInstanz();
  quelleOk = true;
  plexAntwortet = true;
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

describe("einstellungenDaten", () => {
  it("nur für den Owner", async () => {
    await expect(einstellungenDaten({ plexId: 1, admin: false })).rejects.toThrow();
    await expect(einstellungenDaten({ plexId: 2, admin: true })).rejects.toThrow();
  });

  it("alle Bibliotheken des Servers in Plex-Reihenfolge, auch ausgeblendete und Musik, mit Anzahl (null ohne Tautulli-Zahl)", async () => {
    const d = await einstellungenDaten(admin);
    expect(d.bibliotheken).toEqual([
      { id: 1, name: "Filme", typ: "movie", anzahl: 100 },
      { id: 2, name: "Serien", typ: "show", anzahl: 20 },
      { id: 3, name: "Musik", typ: "artist", anzahl: null },
      { id: 4, name: "Clips", typ: "show", anzahl: null },
    ]);
  });

  it("Sammlungen: eindeutige Titel (Schreibweise egal) über Film- und Serienbibliotheken, alphabetisch, Zahlen natürlich, mit Bibliotheken und Summe", async () => {
    const d = await einstellungenDaten(admin);
    expect(d.sammlungen.map((c) => c.titel)).toEqual(["alpha", "Top 2", "Top 10", "Zebra"]);
    expect(d.sammlungen).toEqual([
      { titel: "alpha", bibliotheken: ["Filme", "Serien", "Clips"], anzahl: 2 + 5 + 5 },
      { titel: "Top 2", bibliotheken: ["Serien", "Clips"], anzahl: 4 + 4 },
      { titel: "Top 10", bibliotheken: ["Filme"], anzahl: 1 },
      { titel: "Zebra", bibliotheken: ["Filme"], anzahl: 3 },
    ]);
  });

  it("Quelle antwortet nicht: Daten der übrigen, Fehler gemeldet", async () => {
    quelleOk = false;
    const d = await einstellungenDaten(admin);
    expect(d.fehler).toEqual(["Plex antwortet nicht"]);
    expect(d.bibliotheken).toHaveLength(4);
    expect(d.plexOk).toBe(true); // die Bibliotheken selbst kamen frisch
  });

  it("Plex liefert die Bibliotheken nicht frisch, es gibt nur den älteren Stand (auch wenn der Zwischenspeicher ihn noch als ok führt): die Liste bleibt sichtbar, gilt aber nicht als frisch (Karte gesperrt)", async () => {
    plexAntwortet = false;
    const d = await einstellungenDaten(admin);
    expect(d.plexOk).toBe(false);
    expect(d.bibliotheken).toHaveLength(4);
    expect(d.fehler).toEqual(["Plex antwortet nicht"]);
  });

  it("Anbindung und wirksame Konfiguration als YAML: nur Felder aus foyer.yaml, nie Zugänge", async () => {
    const d = await einstellungenDaten(admin);
    expect(d.anbindung).toEqual({ plexWeb: "https://plex.example.com", seerr: false, kuma: false });
    expect(d.version).toEqual({ foyer: expect.any(String), schema: SCHEMA_STAND });
    expect(d.yaml).not.toMatch(/geheimer-token|TOKEN|KEY|SECRET/);
    // Der Text ist wieder gültige foyer.yaml mit demselben Inhalt
    const i = parseInstanz(d.yaml);
    expect(i).toMatchObject({ name: "Mein Plex", live: { anzeigen: true, alleStreams: true } });
    expect(i.bibliotheken.map((b) => [b.name, b.ausblenden, b.standard, b.merkmale])).toEqual([["Clips", true, false, []], ["Filme", false, true, ["4k"]]]);
    expect(parse(d.yaml).bibliotheken[1]).toEqual({ name: "Filme", standard: true, merkmale: ["4k"] }); // Standardwerte stehen nicht drin
  });

  it("die YAML zeigt die gespeicherten Abschnitte", async () => {
    const { schreibeEinstellung } = await import("./nutzer");
    schreibeEinstellung("allgemein", 0, '{"name":"Aus der Oberfläche","akzent":"#ff8800"}', 1);
    schreibeEinstellung("hinweise", 0, '{"start":"Hallo"}', 1);
    const i = parseInstanz((await einstellungenDaten(admin)).yaml);
    expect(i).toMatchObject({ name: "Aus der Oberfläche", akzent: "#ff8800", hinweise: { start: "Hallo" } });
  });

  it("Testdaten: alle Fixture-Bibliotheken (auch ausgeblendete), Sammlungen aus den Testdaten", async () => {
    vi.stubEnv("FOYER_DATA", "fixtures");
    vi.stubEnv("NODE_ENV", "test");
    const d = await einstellungenDaten(admin);
    expect(d.bibliotheken.length).toBeGreaterThan(8);
    expect(d.bibliotheken.find((b) => b.name === "Musik")?.typ).toBe("artist");
    expect(d.sammlungen.map((c) => c.titel)).toContain("Neu diese Woche");
    // gleicher Titel in zwei Bibliotheken: einmal, mit beiden Namen
    const doppelt = d.sammlungen.find((c) => c.titel === "Neue Folgen diese Woche");
    expect(doppelt?.bibliotheken).toEqual(["Serien", "Anime - Archiv"]);
  });
});

describe("einstellungenStand", () => {
  it("ohne Speicherung: wirksam = yaml, Quelle yaml, Revision 0", () => {
    const s = einstellungenStand();
    expect(s.allgemein).toEqual({ wirksam: { name: "Mein Plex", akzent: null }, yaml: { name: "Mein Plex", akzent: null }, quelle: "yaml", rev: 0 });
    expect(s.bibliotheken.wirksam.map((b) => b.name)).toEqual(["Clips", "Filme"]);
    expect(s.sammlungen).toMatchObject({ wirksam: { ausblenden: [], oben: [] }, quelle: "yaml", rev: 0 });
    expect(s.live).toEqual({ wirksam: { anzeigen: true, alleStreams: true }, yaml: { anzeigen: true, alleStreams: true }, quelle: "yaml", rev: 0 });
    expect(s.schreibbar).toBe(true);
  });

  it("gespeichert: wirksam aus der Oberfläche, yaml unverändert; ungültig wird gemeldet", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { schreibeEinstellung } = await import("./nutzer");
    schreibeEinstellung("zuletzt", 0, '{"modus":"gemischt"}', 1);
    schreibeEinstellung("hinweise", 0, '{"start": 5}', 1);
    const s = einstellungenStand();
    expect(s.zuletzt).toMatchObject({ wirksam: { modus: "gemischt" }, yaml: { modus: "bibliotheken" }, quelle: "oberflaeche", rev: 1 });
    expect(s.hinweise).toMatchObject({ quelle: "oberflaeche", ungueltig: true, rev: 1, wirksam: {} });
    expect(s.zuletzt.ungueltig).toBeUndefined();
  });

  it("live: gespeichert gilt es, foyer.yaml bleibt sichtbar; ungültig zeigt die sichere Ersatzregel (beides aus)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { schreibeEinstellung } = await import("./nutzer");
    schreibeEinstellung("live", 0, '{"anzeigen":false,"alleStreams":false}', 1);
    expect(einstellungenStand().live).toMatchObject({ wirksam: { anzeigen: false, alleStreams: false }, yaml: { anzeigen: true, alleStreams: true }, quelle: "oberflaeche", rev: 1 });
    schreibeEinstellung("live", 1, '{"anzeigen":"ja"}', 1);
    const s = einstellungenStand().live;
    expect(s).toMatchObject({ wirksam: { anzeigen: false, alleStreams: false }, yaml: { anzeigen: true, alleStreams: true }, ungueltig: true, rev: 2 });
  });

  it("yamlText: ohne Hinweise und Standardwerte ein kurzer Text", () => {
    expect(yamlText(parseInstanz(""), [])).toMatch(/^name: Foyer\n/);
  });
});
