import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { schliesseNutzerDb, schreibeEinstellung } from "./nutzer";
import { startPruefung } from "./start";

const ordner = mkdtempSync(join(tmpdir(), "foyer-start-"));
let n = 0;

const GEHEIM = "geheim-token-nie-ausgeben";
const voll: Record<string, string> = {
  NODE_ENV: "production",
  PLEX_URL: "http://plex:32400", PLEX_TOKEN: GEHEIM, TAUTULLI_URL: "http://tautulli:8181", TAUTULLI_KEY: "k",
  FOYER_SESSION_SECRET: "x".repeat(32), FOYER_PUBLIC_URL: "https://guide.example",
};
const setze = (env: Record<string, string | undefined>) => {
  for (const [k, v] of Object.entries({ ...voll, ...env })) vi.stubEnv(k, v as string);
};

beforeEach(() => {
  vi.stubEnv("FOYER_DB_PATH", join(ordner, `t${n++}`, "guide.db"));
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

describe("Startprüfung", () => {
  it("gültige Konfiguration: kein Fehler, keine Warnung", () => {
    setze({});
    expect(startPruefung()).toEqual({ fehler: [], warnungen: [] });
  });

  it("fehlende oder ungültige Variablen: Fehler mit den Namen, nie mit Werten", () => {
    setze({ PLEX_TOKEN: "", FOYER_SESSION_SECRET: "kurz-und-geheim" });
    const { fehler } = startPruefung();
    expect(fehler).toEqual(["[config] Missing or invalid environment variables: PLEX_TOKEN, FOYER_SESSION_SECRET"]);
    expect(fehler.join()).not.toContain("kurz-und-geheim");
  });

  it("ungültige foyer.yaml: Fehler mit dem Pfad, nie mit dem Wert", () => {
    const datei = join(ordner, "foyer.yaml");
    writeFileSync(datei, "name: x\nbibliotheken:\n  - { name: Geheim-Titel, bis: 720 }\n");
    setze({ FOYER_CONFIG: datei });
    const { fehler } = startPruefung();
    expect(fehler).toEqual(["[config] foyer.yaml invalid: bibliotheken.0.bis"]);
    expect(fehler.join()).not.toContain("Geheim-Titel");
  });

  it("Datenbank nicht nutzbar: Fehler ohne Pfad", () => {
    setze({ FOYER_DB_PATH: ordner });
    const { fehler } = startPruefung();
    expect(fehler).toHaveLength(1);
    expect(fehler[0]).toMatch(/^\[sqlite\] /);
    expect(fehler[0]).not.toContain(ordner);
  });

  it("meldet mehrere Fehler auf einmal", () => {
    const datei = join(ordner, "kaputt.yaml");
    writeFileSync(datei, "name: [");
    setze({ TAUTULLI_KEY: "", FOYER_CONFIG: datei });
    expect(startPruefung().fehler.map((f) => f.slice(0, 19))).toEqual(["[config] Missing or", "[config] foyer.yaml"]);
  });

  it("Fixture-Modus (nicht Produktion): keine Zugänge nötig", () => {
    for (const k of Object.keys(voll)) vi.stubEnv(k, "");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("FOYER_DATA", "fixtures");
    expect(startPruefung()).toEqual({ fehler: [], warnungen: [] });
  });

  it("Fixture-Modus gilt in Produktion nicht: die Zugänge fehlen", () => {
    for (const k of Object.keys(voll)) vi.stubEnv(k, "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FOYER_DATA", "fixtures");
    expect(startPruefung().fehler[0]).toContain("PLEX_URL");
  });
});

describe("Einstellungen aus der Weboberfläche", () => {
  it("meldet beim Start nur die Namen der Abschnitte, die foyer.yaml übersteuern; zurückgesetzte nicht", () => {
    setze({});
    schreibeEinstellung("sammlungen", 0, '{"ausblenden":["Geheimer Titel"],"oben":[]}', 1);
    schreibeEinstellung("allgemein", 0, '{"name":"Geheimer Name"}', 1);
    schreibeEinstellung("zuletzt", 0, '{"modus":"gemischt"}', 1);
    schreibeEinstellung("zuletzt", 1, null, 1);
    const { fehler, warnungen } = startPruefung();
    expect(fehler).toEqual([]);
    expect(warnungen).toHaveLength(1);
    expect(warnungen[0]).toMatch(/^\[settings\] .*: allgemein, sammlungen\./);
    expect(warnungen[0]).not.toMatch(/Geheim|gemischt/);
  });
});

describe("FOYER_ALLOW_HTTP", () => {
  const lan = "http://192.168.1.10:3310";

  it("Standard: http-Adresse in Produktion ist ein Fehler, der FOYER_PUBLIC_URL nennt", () => {
    setze({ FOYER_PUBLIC_URL: lan });
    expect(startPruefung().fehler).toEqual(["[config] Missing or invalid environment variables: FOYER_PUBLIC_URL"]);
    setze({ FOYER_PUBLIC_URL: lan, FOYER_ALLOW_HTTP: "false" });
    expect(startPruefung().fehler).toHaveLength(1);
  });

  it("FOYER_ALLOW_HTTP=true: http-Adresse gilt, mit deutlicher Warnung", () => {
    setze({ FOYER_PUBLIC_URL: lan, FOYER_ALLOW_HTTP: "true" });
    const { fehler, warnungen } = startPruefung();
    expect(fehler).toEqual([]);
    expect(warnungen).toHaveLength(1);
    expect(warnungen[0]).toMatch(/^\[security\] FOYER_ALLOW_HTTP=true.*Secure flag.*unencrypted/);
  });

  it("FOYER_ALLOW_HTTP=true mit https: keine Warnung (Secure bleibt)", () => {
    setze({ FOYER_ALLOW_HTTP: "true" });
    expect(startPruefung()).toEqual({ fehler: [], warnungen: [] });
  });

  it("andere Werte als true und false sind ein Fehler mit dem Namen", () => {
    setze({ FOYER_PUBLIC_URL: lan, FOYER_ALLOW_HTTP: "yes" });
    expect(startPruefung().fehler).toEqual(["[config] Missing or invalid environment variables: FOYER_ALLOW_HTTP"]);
  });

  it("FOYER_ALLOW_HTTP erlaubt trotzdem keinen Pfad und keine Zugangsdaten", () => {
    setze({ FOYER_PUBLIC_URL: "http://u:p@192.168.1.10:3310", FOYER_ALLOW_HTTP: "true" });
    expect(startPruefung().fehler).toEqual(["[config] Missing or invalid environment variables: FOYER_PUBLIC_URL"]);
  });
});
