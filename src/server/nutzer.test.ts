import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ordner = mkdtempSync(join(tmpdir(), "foyer-"));
let n = 0;
const nutzer = await import("./nutzer");
const { brauchtOnboarding, merkeLogin, onboardingFertig, onboardingNeu, onboardingStand, onboardingUeberspringen, speichereSchritt, zielNachLogin } = nutzer;
const ich = { plexId: 42, name: "Test" };

beforeEach(() => {
  // frische Datei je Test, Unterordner testet das Anlegen
  process.env.FOYER_DB_PATH = join(ordner, `t${n++}`, "guide.db");
});
afterAll(() => {
  nutzer.schliesseNutzerDb();
  rmSync(ordner, { recursive: true, force: true });
});

describe("Speicher", () => {
  it("prüft den Schreibzugriff bei Start ohne Nutzerzeilen anzulegen und erkennt einen unbenutzbaren Pfad", () => {
    expect(() => nutzer.pruefeNutzerDb()).not.toThrow();
    expect(onboardingStand(ich.plexId)).toBeNull();
    nutzer.schliesseNutzerDb();
    vi.stubEnv("FOYER_DB_PATH", ordner);
    try {
      expect(() => nutzer.pruefeNutzerDb()).toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("kennt niemanden vor dem ersten Login und braucht dann Onboarding", () => {
    expect(onboardingStand(42)).toBeNull();
    expect(brauchtOnboarding(42)).toBe(true);
  });

  it("legt beim ersten Login an und behält den Stand beim nächsten", () => {
    expect(merkeLogin(ich)).toEqual({ schritt: null, geraete: [], fertig: false, uebersprungen: false });
    speichereSchritt(42, "guide");
    expect(merkeLogin({ plexId: 42, name: "Neu" }).schritt).toBe("guide");
  });

  it("speichert Schritt und Geräte, verwirft Unbekanntes", () => {
    merkeLogin(ich);
    speichereSchritt(42, "geraet:lg:2", ["lg", "evil", "apple-tv", "lg"]);
    expect(onboardingStand(42)).toMatchObject({ schritt: "geraet:lg:2", geraete: ["lg", "apple-tv"] });
    speichereSchritt(42, "bibliotheken");
    expect(onboardingStand(42)).toMatchObject({ schritt: "bibliotheken", geraete: ["lg", "apple-tv"] });
    speichereSchritt(42, "geraet:evil:1", ["samsung"]);
    expect(onboardingStand(42)?.schritt).toBe("bibliotheken");
    expect(onboardingStand(42)?.geraete).toEqual(["lg", "apple-tv"]);
  });

  it("trennt Personen", () => {
    merkeLogin(ich);
    merkeLogin({ plexId: 7, name: "Anderer" });
    speichereSchritt(42, "guide", ["lg"]);
    expect(onboardingStand(7)).toMatchObject({ schritt: null, geraete: [] });
  });

  it("fertig und übersprungen beenden den Zwang, Neustart setzt zurück", () => {
    merkeLogin(ich);
    onboardingFertig(42);
    expect(brauchtOnboarding(42)).toBe(false);
    expect(onboardingStand(42)).toMatchObject({ fertig: true, schritt: "fertig" });
    onboardingNeu(42);
    expect(onboardingStand(42)).toMatchObject({ fertig: false, schritt: null });
    expect(brauchtOnboarding(42)).toBe(true);
    onboardingUeberspringen(42);
    expect(brauchtOnboarding(42)).toBe(false);
    expect(onboardingStand(42)?.uebersprungen).toBe(true);
  });

  it("Neustart behält die gewählten Geräte", () => {
    merkeLogin(ich);
    speichereSchritt(42, "guide", ["lg"]);
    onboardingNeu(42);
    expect(onboardingStand(42)?.geraete).toEqual(["lg"]);
  });
});

describe("zielNachLogin", () => {
  it("führt ins Onboarding, solange es offen ist", () => {
    expect(zielNachLogin(ich, "/hilfe")).toBe("/willkommen");
    expect(onboardingStand(42)).not.toBeNull();
  });
  it("danach next oder /, nie ein fremdes Ziel", () => {
    merkeLogin(ich);
    onboardingFertig(42);
    expect(zielNachLogin(ich, "/hilfe")).toBe("/hilfe");
    expect(zielNachLogin(ich, "//evil.com")).toBe("/");
    expect(zielNachLogin(ich, null)).toBe("/");
  });
});

describe("Auf allen Geräten abmelden", () => {
  it("merkt den Zeitpunkt je Person", () => {
    merkeLogin(ich);
    merkeLogin({ plexId: 43, name: "Andere" });
    expect(nutzer.abgemeldetAb(42)).toBeNull();
    nutzer.ueberallAbmelden(42, "Ich", 1000);
    expect(nutzer.abgemeldetAb(42)).toBe(1000);
    expect(nutzer.abgemeldetAb(43)).toBeNull();
  });

  it("greift auch ohne gespeicherte Zeile (Sitzung ohne Login-Eintrag)", () => {
    expect(nutzer.abgemeldetAb(77)).toBeNull();
    nutzer.ueberallAbmelden(77, "Ohne Zeile", 2000);
    expect(nutzer.abgemeldetAb(77)).toBe(2000);
  });

  it("rüstet die Spalte in einer älteren Datei nach", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const { mkdirSync } = await import("node:fs");
    const { dirname } = await import("node:path");
    mkdirSync(dirname(process.env.FOYER_DB_PATH!), { recursive: true });
    const alt = new DatabaseSync(process.env.FOYER_DB_PATH!);
    alt.exec("create table nutzer (plex_id integer primary key, name text not null, erster_login text not null, letzter_login text not null, onboarding_schritt text, onboarding_fertig text, onboarding_uebersprungen text, geraete text not null default '[]')");
    alt.exec("insert into nutzer (plex_id, name, erster_login, letzter_login) values (42, 'Alt', 'x', 'x')");
    alt.close();
    expect(nutzer.abgemeldetAb(42)).toBeNull();
    nutzer.ueberallAbmelden(42, "Alt", 5);
    expect(nutzer.abgemeldetAb(42)).toBe(5);
    expect(nutzer.onboardingStand(42)).toEqual({ schritt: null, geraete: [], fertig: false, uebersprungen: false });
    expect(version()).toBe(2);
  });

  it("neue Datei und Datei ohne Version bekommen die aktuelle Version; ein zweiter Start ändert nichts", () => {
    expect(version()).toBe(0);
    expect(() => nutzer.pruefeNutzerDb()).not.toThrow();
    expect(version()).toBe(2);
    nutzer.merkeLogin(ich);
    nutzer.schliesseNutzerDb();
    expect(nutzer.onboardingStand(42)).not.toBeNull();
    expect(version()).toBe(2);
  });

  it("lässt eine Datei aus einer neueren Foyer-Version unangetastet und meldet das", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const { mkdirSync } = await import("node:fs");
    const { dirname } = await import("node:path");
    mkdirSync(dirname(process.env.FOYER_DB_PATH!), { recursive: true });
    const neu = new DatabaseSync(process.env.FOYER_DB_PATH!);
    neu.exec("create table nutzer (plex_id integer primary key); pragma user_version = 99");
    neu.close();
    expect(() => nutzer.pruefeNutzerDb()).toThrow(/neueren Foyer-Version/);
    expect(version()).toBe(99);
  });
});

/** `pragma user_version` der aktuellen Datei, ohne Foyers eigene Verbindung zu benutzen (und damit zu migrieren) */
function version(): number {
  mkdirSync(dirname(process.env.FOYER_DB_PATH!), { recursive: true });
  const d = new DatabaseSync(process.env.FOYER_DB_PATH!);
  try {
    return (d.prepare("pragma user_version").get() as { user_version: number }).user_version;
  } finally {
    d.close();
  }
}
