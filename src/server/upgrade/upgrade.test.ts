import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ABSCHNITTE, istAbschnitt } from "@/lib/einstellungen";
import { isGeraetSlug, istSchritt } from "@/lib/onboarding";
import { _resetConfig } from "../config";
import { _resetInstanz, einstellungenZustand, instanz, ladeInstanz } from "../instanz";
import { abgemeldetAb, alleBekannten, SCHEMA_STAND, schliesseNutzerDb } from "../nutzer";
import { startPruefung } from "../start";
import { ladeDump } from "./werkzeug";

/**
 * Upgrade-Test: jeder eingefrorene Stand einer früheren Version (Ordner `<version>/` neben dieser Datei: stand.sql, soll.json,
 * foyer.yaml, umgebung.txt) muss mit dem aktuellen Code starten. Ein Stand ist nach dem Release-Tag unveränderlich (CONTRIBUTING.md → Compatibility);
 * bricht dieser Test, bricht das Update für Betreiber, nicht der Stand.
 */
const wurzel = dirname(new URL(import.meta.url).pathname);
const staende = readdirSync(wurzel, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();

/** Gültige Schein-Werte je Pflichtvariable; eine neue Pflichtvariable gehört nicht hierher, sondern ins CHANGELOG (Upgrade notes) */
const WERTE: Record<string, string> = {
  PLEX_URL: "http://127.0.0.1:9",
  PLEX_TOKEN: "schein-token",
  TAUTULLI_URL: "http://127.0.0.1:9",
  TAUTULLI_KEY: "schein-schluessel",
  FOYER_SESSION_SECRET: "s".repeat(32),
  FOYER_PUBLIC_URL: "http://127.0.0.1",
};

/** Sollwerte eines Stands (soll.json, vom Einfrieren geschrieben): was der aktuelle Code aus diesem Stand lesen muss */
interface Soll {
  yaml: Record<string, unknown>;
  wirksam: Record<string, unknown>;
  gespeichert: Record<string, unknown>;
  nutzer: Record<string, { name: string; schritt: string | null; geraete: string[]; fertig: boolean; uebersprungen: boolean; abgemeldetAb: number | null }>;
}

const ordner = mkdtempSync(join(tmpdir(), "foyer-upgrade-"));
let n = 0;
beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  _resetConfig();
  _resetInstanz();
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

describe("Upgrade von eingefrorenen Ständen", () => {
  it("kennt mindestens einen eingefrorenen Stand", () => {
    expect(staende).toContain("0.1.0");
  });

  describe.each(staende)("von Foyer %s", (version) => {
    const quelle = join(wurzel, version);
    const soll = JSON.parse(readFileSync(join(quelle, "soll.json"), "utf8")) as Soll;
    const pflicht = readFileSync(join(quelle, "umgebung.txt"), "utf8").split("\n").filter((z) => z && !z.startsWith("#"));

    it("startet mit der Umgebung und foyer.yaml dieses Stands, migriert und sichert vorher", () => {
      const dir = join(ordner, `s${n++}`);
      const db = join(dir, "guide.db");
      const yaml = join(dir, "foyer.yaml");
      // Dateien wie im Betrieb: Datenbank aus dem Dump, foyer.yaml daneben
      mkdirSync(dir, { recursive: true });
      ladeDump(db, readFileSync(join(quelle, "stand.sql"), "utf8"));
      copyFileSync(join(quelle, "foyer.yaml"), yaml);
      const alt = new DatabaseSync(db, { readOnly: true });
      const altStand = (alt.prepare("pragma user_version").get() as { user_version: number }).user_version;
      const rohNutzer = alt.prepare("select plex_id, name, onboarding_schritt, onboarding_fertig, onboarding_uebersprungen, geraete from nutzer").all() as { plex_id: number; name: string; onboarding_schritt: string | null; onboarding_fertig: string | null; onboarding_uebersprungen: string | null; geraete: string }[];
      alt.close();
      expect(rohNutzer.length).toBeGreaterThan(0);

      vi.stubEnv("FOYER_DB_PATH", db);
      vi.stubEnv("FOYER_CONFIG", yaml);
      for (const name of pflicht) {
        if (!(name in WERTE)) throw new Error(`No test value for required variable ${name}: extend WERTE in upgrade.test.ts`);
        vi.stubEnv(name, WERTE[name]);
      }

      // Startprüfung wie beim Serverstart: Konfiguration, foyer.yaml, Datenbank (die Migration läuft hier)
      const { fehler } = startPruefung();
      expect(fehler).toEqual([]);

      // Gespeicherte Zeilen nach der Migration lesen (eine künftige Migration darf Zeilen umschreiben oder umbenennen; was gleich bleiben muss,
      // steht in soll.json). Eine aktive Zeile eines Abschnitts, den der aktuelle Code nicht kennt, wäre ein ohne Migration umbenannter
      // Abschnitt: sie würde still verworfen. Die zurückgesetzte Zeile (wert NULL) eines früheren Abschnitts ist erlaubt.
      const nach = new DatabaseSync(db, { readOnly: true });
      const rohAbschnitte = nach.prepare("select abschnitt, wert from einstellungen").all() as { abschnitt: string; wert: string | null }[];
      nach.close();
      expect(rohAbschnitte.filter((r) => r.wert !== null && !istAbschnitt(r.abschnitt)).map((r) => r.abschnitt), "active stored rows of sections this code does not know").toEqual([]);

      // Schema-Stand und Sicherung
      const d = new DatabaseSync(db, { readOnly: true });
      expect(d.prepare("pragma user_version").get()).toEqual({ user_version: SCHEMA_STAND });
      d.close();
      if (altStand < SCHEMA_STAND) {
        const sicherung = `${db}.schema-${altStand}.bak`;
        expect(existsSync(sicherung)).toBe(true);
        const s = new DatabaseSync(sicherung, { readOnly: true });
        expect(s.prepare("pragma user_version").get()).toEqual({ user_version: altStand });
        expect(s.prepare("select count(*) as n from nutzer").get()).toEqual({ n: rohNutzer.length });
        s.close();
      }

      // Nutzer und Onboarding-Stände bleiben lesbar
      const bekannt = alleBekannten();
      expect(bekannt.size).toBe(rohNutzer.length);
      for (const r of rohNutzer) {
        const b = bekannt.get(r.plex_id);
        expect(b?.name).toBe(r.name);
        expect(b?.stand.fertig).toBe(!!r.onboarding_fertig);
        expect(b?.stand.uebersprungen).toBe(!!r.onboarding_uebersprungen);
        // Ein Schritt oder Gerät, das es nicht mehr gibt, wird verworfen, nie erfunden
        expect([r.onboarding_schritt, null]).toContain(b?.stand.schritt);
        if (b?.stand.schritt) expect(istSchritt(b.stand.schritt)).toBe(true);
        for (const g of b?.stand.geraete ?? []) expect(JSON.parse(r.geraete)).toContain(g);
      }

      // Sollwerte: jeder eingefrorene Wert kommt unverändert wieder. toMatchObject ist ein Teilmengen-Vergleich: ein neuer Schlüssel mit
      // Standardwert fällt nicht auf, ein geänderter oder fehlender Wert (auch in Listen und Unterobjekten; Listen müssen gleich lang
      // sein) schon. Schritt und Geräte bleiben bewusst tolerant: was es im aktuellen Code nicht mehr gibt, darf verworfen werden.
      expect(Object.keys(soll.nutzer).length).toBe(rohNutzer.length);
      for (const [id, erwartet] of Object.entries(soll.nutzer)) {
        const b = bekannt.get(Number(id));
        expect(b, `user ${id}`).toBeDefined();
        expect({ name: b!.name, fertig: b!.stand.fertig, uebersprungen: b!.stand.uebersprungen, abgemeldetAb: abgemeldetAb(Number(id)) }, `user ${id}`).toEqual({ name: erwartet.name, fertig: erwartet.fertig, uebersprungen: erwartet.uebersprungen, abgemeldetAb: erwartet.abgemeldetAb });
        expect(b!.stand.schritt, `step of user ${id}`).toBe(istSchritt(erwartet.schritt) ? erwartet.schritt : null);
        expect([...b!.stand.geraete].sort(), `devices of user ${id}`).toEqual(erwartet.geraete.filter(isGeraetSlug).sort());
      }
      expect(ladeInstanz(yaml)).toMatchObject(soll.yaml);
      expect(instanz()).toMatchObject(soll.wirksam);
      expect(einstellungenZustand().werte).toMatchObject(soll.gespeichert);

      // foyer.yaml dieses Stands lädt, und jede gespeicherte Zeile ist mit dem aktuellen Schema gültig
      expect(() => ladeInstanz(yaml)).not.toThrow();
      const z = einstellungenZustand();
      for (const a of ABSCHNITTE) {
        const roh = rohAbschnitte.find((r) => r.abschnitt === a);
        expect(z.abschnitte[a].ungueltig, `section ${a} is invalid`).toBe(false);
        expect(z.abschnitte[a].aktiv).toBe(!!roh && roh.wert !== null);
        expect(z.abschnitte[a].rev).toBeGreaterThanOrEqual(roh ? 1 : 0);
      }
      expect(z.wirksam.gesperrt).toBeUndefined();
      expect(Object.keys(z.werte).sort()).toEqual(rohAbschnitte.filter((r) => r.wert !== null && (ABSCHNITTE as readonly string[]).includes(r.abschnitt)).map((r) => r.abschnitt).sort());
    });
  });
});
