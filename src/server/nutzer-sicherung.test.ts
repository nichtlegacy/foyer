import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onboardingStand, SCHEMA_STAND, schliesseNutzerDb, sichereVorMigration, SicherungError, pruefeNutzerDb } from "./nutzer";
import { startPruefung } from "./start";

/** Automatische Sicherung vor der Migration einer vorhandenen Datenbank (nutzer.ts, sichereVorMigration) */
const ordner = mkdtempSync(join(tmpdir(), "foyer-sicherung-"));
let n = 0;
let dbPfad: string;

beforeEach(() => {
  dbPfad = join(ordner, `t${n++}`, "guide.db");
  vi.stubEnv("FOYER_DB_PATH", dbPfad);
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

/** Eine Datei auf dem Stand von Version 1 (Tabelle nutzer, keine Einstellungen) mit einer Person, im WAL-Modus wie im Betrieb */
function altesStandDatei(wal = true) {
  mkdirSync(dirname(dbPfad), { recursive: true });
  const d = new DatabaseSync(dbPfad);
  if (wal) d.exec("pragma journal_mode = wal");
  d.exec("create table nutzer (plex_id integer primary key, name text not null, erster_login text not null, letzter_login text not null, onboarding_schritt text, onboarding_fertig text, onboarding_uebersprungen text, geraete text not null default '[]', abgemeldet_ab integer)");
  d.exec("insert into nutzer (plex_id, name, erster_login, letzter_login, geraete) values (42, 'Alt', 'x', 'x', '[\"lg\"]')");
  d.exec("pragma user_version = 1");
  return d;
}
const bak = (stand: number) => `${dbPfad}.schema-${stand}.bak`;
const lies = (pfad: string, sql: string) => {
  const d = new DatabaseSync(pfad);
  try {
    return d.prepare(sql).all();
  } finally {
    d.close();
  }
};

describe("Sicherung vor der Migration", () => {
  it("legt vor der Migration eine Kopie mit altem Stand und Daten an, auch wenn sie noch im WAL stehen", () => {
    const alt = altesStandDatei();
    // Die Verbindung bleibt offen: ihre Änderungen stehen noch im WAL, nicht in der Hauptdatei
    expect(onboardingStand(42)).toMatchObject({ geraete: ["lg"] });
    alt.close();
    const v = lies(dbPfad, "pragma user_version")[0] as { user_version: number };
    expect(v.user_version).toBe(SCHEMA_STAND);
    expect(existsSync(bak(1))).toBe(true);
    expect(lies(bak(1), "pragma user_version")).toEqual([{ user_version: 1 }]);
    expect(lies(bak(1), "select plex_id, name from nutzer")).toEqual([{ plex_id: 42, name: "Alt" }]);
    expect(lies(bak(1), "select name from sqlite_master where name = 'einstellungen'")).toEqual([]);
    // Nur die Sicherung kommt dazu, keine Temp-Datei
    expect(readdirSync(dirname(dbPfad)).filter((f) => f.includes(".bak") || f.includes(".tmp"))).toEqual(["guide.db.schema-1.bak"]);
  });

  it("sichert auch eine Datei ohne Versionsnummer (Stand 0), sofern sie Nutzerdaten hat", () => {
    altesStandDatei().exec("pragma user_version = 0");
    pruefeNutzerDb();
    expect(lies(bak(0), "select plex_id from nutzer")).toEqual([{ plex_id: 42 }]);
  });

  /** Alle Sicherungen des Stands 1, die erste (ohne Zeit im Namen) zuerst */
  const sicherungen = () => readdirSync(dirname(dbPfad)).filter((n) => n.includes(".schema-1.") && n.endsWith(".bak")).sort((a, b) => a.length - b.length);

  it("überschreibt eine vorhandene Sicherung desselben Stands nicht; wurde die Datenbank danach noch geändert, entsteht eine weitere daneben", () => {
    altesStandDatei().close();
    pruefeNutzerDb();
    schliesseNutzerDb();
    // Wie nach einem Rückweg: die Datei wieder auf Stand 1, mit der alten Version weitergearbeitet (Person geändert), später erneut aktualisiert
    const d = new DatabaseSync(dbPfad);
    d.exec("pragma user_version = 1; update nutzer set name = 'Neu'");
    d.close();
    pruefeNutzerDb();
    expect(lies(bak(1), "select name from nutzer")).toEqual([{ name: "Alt" }]);
    expect(sicherungen()).toHaveLength(2);
    expect(lies(join(dirname(dbPfad), sicherungen()[1]), "select name from nutzer")).toEqual([{ name: "Neu" }]);
  });

  it("eine Änderung, die nur im WAL steht und das Datum der Datei nicht ändert, bekommt trotzdem eine weitere Sicherung", () => {
    altesStandDatei().close();
    pruefeNutzerDb();
    schliesseNutzerDb();
    // Die alte Version schreibt weiter und endet ohne Checkpoint: die Verbindung bleibt offen, das Datum der Hauptdatei wird zurückgestellt
    const offen = new DatabaseSync(dbPfad);
    offen.exec("pragma user_version = 1; update nutzer set name = 'Nur im WAL'");
    utimesSync(dbPfad, new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000));
    pruefeNutzerDb();
    offen.close();
    expect(sicherungen()).toHaveLength(2);
    expect(lies(join(dirname(dbPfad), sicherungen()[1]), "select name from nutzer")).toEqual([{ name: "Nur im WAL" }]);
  });

  it("legt keine weitere Sicherung an, solange der Inhalt seit der letzten unverändert ist (Neustart nach gescheiterter Migration)", () => {
    const d = altesStandDatei();
    sichereVorMigration(d, dbPfad);
    // Die Migration scheitert und wird zurückgerollt, der nächste Start sichert wieder: derselbe Inhalt, keine zweite Kopie
    d.exec("begin immediate; create table einstellungen (abschnitt text primary key); rollback");
    sichereVorMigration(d, dbPfad);
    d.close();
    const neu = new DatabaseSync(dbPfad);
    sichereVorMigration(neu, dbPfad);
    neu.close();
    expect(sicherungen()).toHaveLength(1);
    expect(readdirSync(dirname(dbPfad)).filter((x) => x.endsWith(".tmp"))).toEqual([]);
  });

  it("eine alte Sicherung, die sich nicht lesen lässt, verhindert weder die neue Sicherung noch die Migration", () => {
    const d = altesStandDatei();
    sichereVorMigration(d, dbPfad);
    d.close();
    chmodSync(bak(1), 0o000);
    try {
      pruefeNutzerDb();
    } finally {
      chmodSync(bak(1), 0o600);
    }
    expect(lies(dbPfad, "pragma user_version")).toEqual([{ user_version: SCHEMA_STAND }]);
    expect(lies(bak(1), "select name from nutzer")).toEqual([{ name: "Alt" }]);
    // Als root wäre die Datei trotzdem lesbar und inhaltsgleich: dann bleibt es bei einer Sicherung
    expect(sicherungen().length).toBeGreaterThanOrEqual(1);
    if (process.getuid?.() !== 0) expect(sicherungen()).toHaveLength(2);
  });

  it("die Sicherung ist nicht breiter lesbar als die Datenbank", () => {
    altesStandDatei().close();
    chmodSync(dbPfad, 0o600);
    pruefeNutzerDb();
    expect(statSync(bak(1)).mode & 0o777).toBe(0o600);
  });

  it("braucht für eine neue, leere Datenbank keine Sicherung und für eine aktuelle ebenfalls nicht", () => {
    pruefeNutzerDb();
    schliesseNutzerDb();
    pruefeNutzerDb();
    expect(readdirSync(dirname(dbPfad))).not.toContainEqual(expect.stringContaining(".bak"));
  });

  it("migriert nicht, wenn die Sicherung scheitert, und meldet es beim Start benannt", () => {
    altesStandDatei().close();
    // Ein gefüllter Ordner unter dem Temp-Namen der Kopie: Löschen und Anlegen der Kopie scheitern
    mkdirSync(`${bak(1)}.${process.pid}.tmp`);
    mkdirSync(`${bak(1)}.${process.pid}.tmp/blockiert`);
    expect(() => pruefeNutzerDb()).toThrow(SicherungError);
    expect(existsSync(bak(1))).toBe(false);
    expect(lies(dbPfad, "pragma user_version")).toEqual([{ user_version: 1 }]);
    expect(lies(dbPfad, "select name from sqlite_master where name = 'einstellungen'")).toEqual([]);
    // Startprüfung: eigene Meldung, nicht die allgemeine
    vi.stubEnv("PLEX_URL", "http://127.0.0.1:9");
    const { fehler } = startPruefung();
    expect(fehler.join("\n")).toMatch(/\[sqlite\] The automatic backup before the database migration failed/);
    expect(lies(dbPfad, "pragma user_version")).toEqual([{ user_version: 1 }]);
  });
});
