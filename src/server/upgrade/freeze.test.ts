import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import type { z } from "zod";
import { MERKMALE } from "@/lib/bibliotheken";
import { ABSCHNITTE, type Abschnitt } from "@/lib/einstellungen";
import { ConfigError, loadConfig } from "../config";
import { _resetInstanz, allgemeinSchema, bibliothekenSchema, einstellungenZustand, hinweiseSchema, instanz, liveSchema, parseInstanz, pruefeAbschnitt, sammlungenSchema, schema, zuletztSchema } from "../instanz";
import { abgemeldetAb, alleBekannten, merkeLogin, onboardingFertig, onboardingUeberspringen, schliesseNutzerDb, schreibeEinstellung, speichereSchritt, ueberallAbmelden } from "../nutzer";
import { dumpe, fehlendeSchluessel, fehlendeWerte } from "./werkzeug";

/**
 * Erzeugt den eingefrorenen Stand einer Version aus dem aktuellen Code: `npm run upgrade:freeze -- <version>` (scripts/upgrade-freeze.mjs
 * setzt FOYER_FREEZE und startet nur diese Datei). Siehe CONTRIBUTING.md → Compatibility.
 */
// Ohne die Variable (jeder normale Testlauf) läuft dasselbe als Probe in einen Temp-Ordner: ein neuer Schlüssel, der im Stand fehlen
// würde, oder ein Fehler im Einfrieren fällt so beim Entwickeln auf, nicht erst am Tag des Release
const version = process.env.FOYER_FREEZE || "probe";
const ordner = mkdtempSync(join(tmpdir(), "foyer-freeze-"));
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

/** Je Abschnitt ein gültiger Wert (erfundene Daten); ein neuer Abschnitt in ABSCHNITTE bricht hier ab, bis er ergänzt ist */
const ABSCHNITT_WERTE: Record<Abschnitt, unknown> = {
  allgemein: { name: "Beispiel-Server", akzent: "#3a86ff" },
  zuletzt: { modus: "gemischt" },
  live: { anzeigen: true, alleStreams: true },
  hinweise: { start: "Willkommen! Das ist ein erfundener Hinweis.", bibliothek: "Ein erfundener Hinweis für die Bibliothek.", wuensche: "Bitte nur Titel wünschen, die es in guter Qualität gibt.", hilfe: "Ein erfundener Hinweis für die Hilfe." },
  bibliotheken: [
    { name: "Filme", kurz: "Alles, was ihr euch wünscht", bis: 1080, standard: true },
    { name: "Filme 4K", kurz: "Ausgewählte Filme in 4K", bis: 2160, qualitaet: "2160p", merkmale: ["4k"] },
    { name: "Archiv", ausblenden: true },
    { name: "Alle Schlüssel", kurz: "Ein Eintrag mit jedem Schlüssel", text: "Ein längerer erfundener Text.", bis: 1080, qualitaet: "1080p", standard: false, karussell: true, zuletzt: true, merkmale: [...MERKMALE], ausblenden: false },
  ],
  sammlungen: { ausblenden: ["Technische Sammlung"], oben: ["Empfehlungen"] },
};

/** foyer.example.yaml mit den auskommentierten optionalen Schlüsseln (akzent, hinweise, sammlungen) eingeschaltet */
function alleOptionalen(beispiel: string): string {
  const yaml = beispiel
    .split("\n")
    .map((z) => (/^# (akzent:|hinweise:|sammlungen:)/.test(z) || /^#( {2,}|$)/.test(z) ? z.replace(/^# ?/, "") : z))
    .join("\n");
  // Das Beispiel zeigt von den Hinweisen nur `wuensche` und kein Eintrag der Bibliotheken setzt jeden Schlüssel; der Stand ergänzt
  // beides (erfundene Werte), damit jeder Schlüssel des Schemas gespeichert ist. Alle Merkmale stehen hier UND in ABSCHNITT_WERTE: eine
  // Umbenennung muss in foyer.yaml und in den gespeicherten Zeilen auffallen
  return yaml.replace("  - name: Series\n", `  - name: Alle Schlüssel\n    kurz: Ein Eintrag mit jedem Schlüssel\n    text: Ein längerer erfundener Text.\n    bis: 2160\n    qualitaet: 2160p\n    standard: false\n    karussell: true\n    zuletzt: true\n    merkmale: [${MERKMALE.join(", ")}]\n    ausblenden: false\n  - name: Series\n`).replace("hinweise:\n", "hinweise:\n  start: Ein erfundener Hinweis für die Startseite.\n  bibliothek: Ein erfundener Hinweis für die Bibliothek.\n  hilfe: Ein erfundener Hinweis für die Hilfe.\n");
}

/** Schema je gespeichertem Abschnitt, für die Vollständigkeitsprüfung von ABSCHNITT_WERTE */
const ABSCHNITT_SCHEMA: Record<Abschnitt, z.ZodType> = { allgemein: allgemeinSchema, zuletzt: zuletztSchema, live: liveSchema, hinweise: hinweiseSchema, bibliotheken: bibliothekenSchema, sammlungen: sammlungenSchema };

describe("Stand einfrieren", () => {
  it("schreibt stand.sql, soll.json, foyer.yaml und umgebung.txt", () => {
    const ziel = process.env.FOYER_FREEZE ? join(process.cwd(), "src/server/upgrade", version) : join(ordner, "probe");
    if (existsSync(ziel) && process.env.FOYER_FREEZE_REPLACE !== "1") throw new Error(`${ziel} exists: frozen states are never changed (--replace only when re-creating at the release tag)`);
    const db = join(ordner, "guide.db");
    vi.stubEnv("FOYER_DB_PATH", db);
    _resetInstanz();

    // Nutzer: über die echten Funktionen, damit der Stand so aussieht wie im Betrieb
    merkeLogin({ plexId: 1001, name: "Gast Eins" });
    speichereSchritt(1001, "geraet:apple-tv:3", ["apple-tv", "lg"]);
    merkeLogin({ plexId: 1002, name: "Gast Zwei" });
    speichereSchritt(1002, "guide", ["lg"]);
    onboardingFertig(1002);
    merkeLogin({ plexId: 1003, name: "Gast Drei" });
    onboardingUeberspringen(1003);
    ueberallAbmelden(1004, "Gast Vier", 1_700_000_000);
    // Einstellungen: je Abschnitt eine gültige Zeile, dazu eine zurückgesetzte (rev zählt weiter, wert NULL) eines Abschnitts, den es nicht mehr gibt
    for (const a of ABSCHNITTE) {
      // wie bei foyer.yaml: jeder Schlüssel des Abschnitts ist gesetzt, sonst fände der Test die Umbenennung nie
      const luecken = fehlendeSchluessel(ABSCHNITT_SCHEMA[a], ABSCHNITT_WERTE[a], a);
      if (luecken.length) throw new Error(`The stored section ${a} does not set every key of its schema, missing: ${luecken.join(", ")}. Set them in ABSCHNITT_WERTE (freeze.test.ts).`);
      const r = pruefeAbschnitt(a, ABSCHNITT_WERTE[a]);
      if (!r.ok) throw new Error(`Section ${a} is invalid: ${r.felder.join(", ")}`);
      expect(schreibeEinstellung(a, 0, r.json, 1001)).toEqual({ ok: true, rev: 1 });
    }
    schreibeEinstellung("ehemalig", 0, "{}", 1001);
    schreibeEinstellung("ehemalig", 1, null, 1001);
    schliesseNutzerDb();

    // Pflichtvariablen: genau die, die eine leere Umgebung als fehlend meldet
    let pflicht: string[] = [];
    try {
      loadConfig({});
    } catch (e) {
      if (!(e instanceof ConfigError)) throw e;
      pflicht = [...e.namen].sort();
    }
    expect(pflicht.length).toBeGreaterThan(0);

    const yaml = alleOptionalen(readFileSync(join(process.cwd(), "foyer.example.yaml"), "utf8"));
    // Vollständigkeit: jeder Schlüssel des Schemas ist gesetzt (Pfade aus dem Schema, nicht aus einer Liste), sonst fände der Upgrade-Test
    // eine Umbenennung dieses Schlüssels nie
    const fehlt = fehlendeSchluessel(schema, parse(yaml));
    if (fehlt.length) throw new Error(`The frozen foyer.yaml does not set every key of the schema, missing: ${fehlt.join(", ")}. Set them in alleOptionalen() (freeze.test.ts).`);
    // Schlüssel mit fester Wertemenge (z. B. alle Merkmale, beide Modi von „Zuletzt“): jeder Wert kommt in foyer.yaml oder einem Abschnitt vor
    const wertLuecken = fehlendeWerte([[schema, parse(yaml), ""], ...ABSCHNITTE.map((a): [z.ZodType, unknown, string] => [ABSCHNITT_SCHEMA[a], ABSCHNITT_WERTE[a], a])]);
    if (wertLuecken.length) throw new Error(`The frozen state does not use every value of a fixed set, missing: ${wertLuecken.join(", ")}. Add them to alleOptionalen() or ABSCHNITT_WERTE (freeze.test.ts).`);
    const yamlPfad = join(ordner, "foyer.yaml");
    writeFileSync(yamlPfad, yaml);
    vi.stubEnv("FOYER_CONFIG", yamlPfad);
    _resetInstanz();
    // Sollwerte (soll.json): was der aktuelle Code aus diesem Stand lesen muss; der Upgrade-Test vergleicht als Teilmenge. Zeitstempel
    // (Logins) stehen nicht darin, sie sind bei jedem Einfrieren anders.
    const soll = {
      yaml: parseInstanz(yaml),
      wirksam: instanz(),
      // Die gespeicherten Abschnitte für sich: die wirksame Instanz zeigt einen dort verlorenen Wert nicht, wenn foyer.yaml denselben liefert
      gespeichert: einstellungenZustand().werte,
      nutzer: Object.fromEntries([...alleBekannten()].map(([id, b]) => [id, { name: b.name, ...b.stand, abgemeldetAb: abgemeldetAb(id) }])),
    };
    expect(soll.wirksam.live.alleStreams).toBe(true);
    expect(Object.keys(soll.nutzer).length).toBeGreaterThan(0);
    schliesseNutzerDb();

    const d = new DatabaseSync(db);
    const sql = dumpe(d, `-- Foyer ${version}: frozen state (invented data). Generated by "npm run upgrade:freeze -- ${version}"; never edit by hand.`);
    d.close();
    mkdirSync(ziel, { recursive: true });
    writeFileSync(join(ziel, "stand.sql"), sql);
    writeFileSync(join(ziel, "foyer.yaml"), yaml);
    writeFileSync(join(ziel, "soll.json"), `${JSON.stringify(soll, null, 2)}\n`);
    writeFileSync(join(ziel, "umgebung.txt"), `# Foyer ${version}: names of the required environment variables (no values)\n${pflicht.join("\n")}\n`);
  });
});
