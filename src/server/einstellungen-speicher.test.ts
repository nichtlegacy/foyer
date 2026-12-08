import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetInstanz, einstellungenZustand, instanz, pruefeAbschnitt } from "./instanz";
import { dbPfad as speicherPfad, einstellungenSumme, einstellungenZeilen, migriere, schliesseNutzerDb, schreibeEinstellung } from "./nutzer";
import { bauInfos } from "./bibliotheken";

/** Speicher der Einstellungen (Migration 2, Revisionen) und ihre Überlagerung von foyer.yaml in instanz() */
const ordner = mkdtempSync(join(tmpdir(), "foyer-einst-"));
let n = 0;
let dbPfad: string;
const yamlPfad = join(ordner, "foyer.yaml");

beforeEach(() => {
  dbPfad = join(ordner, `t${n++}`, "guide.db");
  vi.stubEnv("FOYER_DB_PATH", dbPfad);
  vi.stubEnv("FOYER_CONFIG", yamlPfad);
  writeFileSync(yamlPfad, "");
  _resetInstanz();
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

const OWNER = 1;
const speichere = (a: string, rev: number, wert: unknown) => schreibeEinstellung(a, rev, JSON.stringify(wert), OWNER);
const version = (pfad = dbPfad) => {
  const d = new DatabaseSync(pfad);
  try {
    return (d.prepare("pragma user_version").get() as { user_version: number }).user_version;
  } finally {
    d.close();
  }
};
/** Schreibt wie ein anderes Bündel oder ein anderer Prozess: über eine eigene Verbindung, an Foyers Handle vorbei */
const direkt = (sql: string, ...werte: (string | number | null)[]) => {
  einstellungenZeilen(); // legt Datei und Tabelle an, falls es sie noch nicht gibt
  const d = new DatabaseSync(dbPfad);
  d.exec("pragma busy_timeout = 3000");
  d.prepare(sql).run(...werte);
  d.close();
};
const zeile = (abschnitt: string, wert: string | null, rev: number) =>
  direkt("insert into einstellungen (abschnitt, wert, rev, geaendert, von) values (?, ?, ?, ?, ?) on conflict(abschnitt) do update set wert = excluded.wert, rev = excluded.rev", abschnitt, wert, rev, "2026-01-01T00:00:00.000Z", OWNER);

describe("Migration 2", () => {
  it("rüstet eine Datei der Version 1 nach, ohne Nutzerdaten anzufassen", () => {
    mkdirSync(dirname(dbPfad), { recursive: true });
    const alt = new DatabaseSync(dbPfad);
    alt.exec("create table nutzer (plex_id integer primary key, name text not null, erster_login text not null, letzter_login text not null, onboarding_schritt text, onboarding_fertig text, onboarding_uebersprungen text, geraete text not null default '[]', abgemeldet_ab integer)");
    alt.exec("insert into nutzer (plex_id, name, erster_login, letzter_login) values (42, 'Alt', 'x', 'x')");
    alt.exec("pragma user_version = 1");
    alt.close();
    expect(einstellungenZeilen()).toEqual([]);
    expect(version()).toBe(2);
    const d = new DatabaseSync(dbPfad);
    expect(d.prepare("select name from nutzer where plex_id = 42").get()).toEqual({ name: "Alt" });
    expect((d.prepare("pragma table_info(einstellungen)").all() as { name: string }[]).map((c) => c.name)).toEqual(["abschnitt", "wert", "rev", "geaendert", "von"]);
    d.close();
  });

  it("läuft auf einer Datei der Version 2 nicht noch einmal", () => {
    einstellungenZeilen();
    const d = new DatabaseSync(dbPfad);
    d.exec("insert into einstellungen values ('zuletzt', null, 3, 'x', 1)");
    migriere(d);
    expect(d.prepare("select rev from einstellungen").get()).toEqual({ rev: 3 });
    d.close();
  });
});

describe("Speicher: Revision, Konflikt, Zurücksetzen", () => {
  it("erste Speicherung mit rev 0 ergibt 1, danach zählt die Revision weiter", () => {
    expect(speichere("allgemein", 0, { name: "A" })).toEqual({ ok: true, rev: 1 });
    expect(speichere("allgemein", 1, { name: "B" })).toEqual({ ok: true, rev: 2 });
    expect(einstellungenZeilen()).toMatchObject([{ abschnitt: "allgemein", wert: '{"name":"B"}', rev: 2, von: OWNER }]);
  });

  it("weicht die Revision ab, ändert sich nichts (Konflikt)", () => {
    speichere("allgemein", 0, { name: "A" });
    expect(speichere("allgemein", 0, { name: "X" })).toEqual({ ok: false, grund: "konflikt" });
    expect(speichere("allgemein", 5, { name: "X" })).toEqual({ ok: false, grund: "konflikt" });
    expect(speichere("zuletzt", 1, { modus: "gemischt" })).toEqual({ ok: false, grund: "konflikt" });
    expect(einstellungenZeilen().map((z) => [z.abschnitt, z.wert, z.rev])).toEqual([["allgemein", '{"name":"A"}', 1]]);
  });

  it("Zurücksetzen: wert NULL, die Zeile bleibt und rev zählt weiter; danach speichern mit der neuen Revision", () => {
    speichere("allgemein", 0, { name: "A" });
    expect(schreibeEinstellung("allgemein", 1, null, OWNER)).toEqual({ ok: true, rev: 2 });
    expect(einstellungenZeilen()).toMatchObject([{ abschnitt: "allgemein", wert: null, rev: 2 }]);
    expect(speichere("allgemein", 1, { name: "B" })).toEqual({ ok: false, grund: "konflikt" });
    expect(speichere("allgemein", 2, { name: "B" })).toEqual({ ok: true, rev: 3 });
  });

  it("Zurücksetzen ohne gespeicherte Zeile ist ein Nichtstun", () => {
    expect(schreibeEinstellung("allgemein", 0, null, OWNER)).toEqual({ ok: true, rev: 0 });
    expect(einstellungenZeilen()).toEqual([]);
  });

  it("die Prüfsumme wächst mit jeder Änderung, auch beim Zurücksetzen, und hängt am Pfad der Datei", () => {
    einstellungenZeilen();
    const a = einstellungenSumme();
    speichere("zuletzt", 0, { modus: "gemischt" });
    const b = einstellungenSumme();
    schreibeEinstellung("zuletzt", 1, null, OWNER);
    const c = einstellungenSumme();
    expect(new Set([a, b, c]).size).toBe(3);
    expect(a).toContain(dbPfad);
  });

  it("Testdaten schreiben ohne ausdrücklichen Pfad in eine eigene Datei, nie in die der echten Instanz", () => {
    vi.stubEnv("FOYER_DB_PATH", "");
    vi.stubEnv("FOYER_DATA", "");
    expect(speicherPfad()).toMatch(/[\\/]data[\\/]guide\.db$/);
    vi.stubEnv("FOYER_DATA", "fixtures");
    expect(speicherPfad()).toMatch(/[\\/]data[\\/]guide-fixtures\.db$/);
    // in Produktion gibt es keine Testdaten, also auch keine zweite Datei
    vi.stubEnv("NODE_ENV", "production");
    expect(speicherPfad()).toMatch(/[\\/]data[\\/]guide\.db$/);
    vi.stubEnv("FOYER_DB_PATH", dbPfad);
    expect(speicherPfad()).toBe(dbPfad);
  });

  it("legt ohne Datei nichts an: keine Summe, keine Datei", () => {
    expect(einstellungenSumme()).toBeNull();
    expect(existsSync(dbPfad)).toBe(false);
    expect(instanz().name).toBe("Foyer");
    expect(existsSync(dbPfad)).toBe(false);
  });
});

describe("instanz(): Überlagerung von foyer.yaml", () => {
  it("ohne Überschreibung gilt foyer.yaml", () => {
    writeFileSync(yamlPfad, "name: Mein Plex\nakzent: '#AABBCC'\nzuletzt: { modus: gemischt }\n");
    schliesseNutzerDb();
    einstellungenZeilen(); // legt die Datei an
    _resetInstanz();
    expect(instanz()).toMatchObject({ name: "Mein Plex", akzent: "#aabbcc", zuletzt: { modus: "gemischt" } });
    expect(instanz().gesperrt).toBeUndefined();
  });

  it("gespeicherte Abschnitte haben Vorrang, abschnittsweise ersetzend; Übriges bleibt aus foyer.yaml", () => {
    writeFileSync(yamlPfad, "name: Mein Plex\nakzent: '#aabbcc'\nhinweise: { start: Aus der YAML, hilfe: Auch YAML }\nsammlungen: { ausblenden: [Technik] }\nkuma: { dienste: [{ id: 1, name: Plex }] }\n");
    speichere("allgemein", 0, { name: "Neu" });
    speichere("hinweise", 0, { start: "Aus der Oberfläche" });
    speichere("sammlungen", 0, { ausblenden: ["Kometa"], oben: ["Neu hier"] });
    const i = instanz();
    expect(i.name).toBe("Neu");
    expect(i.akzent).toBe("#aabbcc"); // allgemein ersetzt je Feld: kein akzent gespeichert = foyer.yaml
    expect(i.hinweise).toEqual({ start: "Aus der Oberfläche" }); // ersetzt den ganzen Abschnitt, `hilfe` aus der YAML entfällt
    expect(i.sammlungen).toEqual({ ausblenden: ["Kometa"], oben: ["Neu hier"] });
    expect(i.kuma.dienste).toHaveLength(1);
    const z = einstellungenZustand();
    expect(z.abschnitte.allgemein).toMatchObject({ rev: 1, aktiv: true, ungueltig: false });
    expect(z.abschnitte.zuletzt).toMatchObject({ rev: 0, aktiv: false });
  });

  it("akzent: null heißt kein Akzent, auch wenn foyer.yaml einen setzt; ein Hex-Wert wird kleingeschrieben", () => {
    writeFileSync(yamlPfad, "akzent: '#aabbcc'\n");
    speichere("allgemein", 0, { akzent: null });
    expect(instanz().akzent).toBeUndefined();
    expect(instanz().name).toBe("Foyer");
    speichere("allgemein", 1, { akzent: "#FF8800" });
    expect(instanz().akzent).toBe("#ff8800");
  });

  it("Zurücksetzen: foyer.yaml gilt wieder, die Revision bleibt", () => {
    writeFileSync(yamlPfad, "zuletzt: { modus: bibliotheken }\n");
    speichere("zuletzt", 0, { modus: "gemischt" });
    expect(instanz().zuletzt.modus).toBe("gemischt");
    schreibeEinstellung("zuletzt", 1, null, OWNER);
    expect(instanz().zuletzt.modus).toBe("bibliotheken");
    expect(einstellungenZustand().abschnitte.zuletzt).toMatchObject({ rev: 2, aktiv: false, ungueltig: false });
  });

  it("Revision über Bündelgrenzen: ein Schreiben an Foyers Handle vorbei wird beim nächsten Aufruf bemerkt", () => {
    speichere("allgemein", 0, { name: "Eins" });
    expect(instanz().name).toBe("Eins");
    const vorher = einstellungenZustand();
    expect(einstellungenZustand()).toBe(vorher); // gleiche Summe: nicht neu berechnet
    zeile("allgemein", '{"name":"Zwei"}', 2); // anderer Prozess
    expect(instanz().name).toBe("Zwei");
    zeile("allgemein", null, 3); // zurückgesetzt, ebenfalls von außen
    expect(instanz().name).toBe("Foyer");
  });

  it("von Hand geänderte Zeile bei gleicher Revision: wirkt beim nächsten Aufruf, eine beschädigte Liste sperrt sofort (fail closed)", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    speichere("bibliotheken", 0, [{ name: "Filme" }]);
    speichere("allgemein", 0, { name: "Eins" });
    expect(instanz().gesperrt).toBeUndefined();
    // direkt in der Datei geändert, die Revision bleibt stehen
    zeile("allgemein", '{"name":"Zwei"}', 1);
    expect(instanz().name).toBe("Zwei");
    zeile("bibliotheken", JSON.stringify([{ name: "Filme", bis: 720 }]), 1);
    expect(instanz().gesperrt).toEqual({ bibliotheken: true, sammlungen: false });
    // ohne weitere Änderung von außen wird nicht jedes Mal neu berechnet
    const stand = einstellungenZustand();
    expect(einstellungenZustand()).toBe(stand);
    // schreibt eine andere Verbindung etwas anderes (Anmeldung, Onboarding), bleiben die Zeilen gleich: der Stand bleibt derselbe
    direkt("insert into nutzer (plex_id, name, erster_login, letzter_login) values (?, ?, ?, ?)", 5, "Gast", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
    expect(einstellungenZustand()).toBe(stand);
  });

  it("ungültige Zeile `bibliotheken`: alle Bibliotheken ausgeblendet, `sammlungen`/`allgemein` bleiben davon unberührt", () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(yamlPfad, "bibliotheken: [{ name: Filme }]\nname: Aus YAML\n");
    speichere("allgemein", 0, { name: "Neu" });
    zeile("bibliotheken", JSON.stringify([{ name: "Filme", bis: 720 }]), 1);
    const i = instanz();
    expect(i.gesperrt).toEqual({ bibliotheken: true, sammlungen: false });
    expect(i.name).toBe("Neu");
    expect(i.bibliotheken.map((b) => b.name)).toEqual(["Filme"]); // die YAML-Liste, aber ...
    expect(bauInfos([{ id: 1, name: "Filme", typ: "movie" }, { id: 2, name: "Neu dazu", typ: "show" }], i.bibliotheken, true).map((b) => b.ausblenden)).toEqual([true, true]); // ... alles ausgeblendet
    expect(einstellungenZustand().abschnitte.bibliotheken).toMatchObject({ aktiv: true, ungueltig: true, rev: 1 });
    expect(fehler).toHaveBeenCalledTimes(1);
    expect(String(fehler.mock.calls[0][0])).toContain('"bibliotheken"');
    expect(String(fehler.mock.calls[0][0])).not.toContain("720");
    instanz();
    expect(fehler).toHaveBeenCalledTimes(1); // einmal je Revision
  });

  it("ungültige Zeile `sammlungen`: alle Sammlungen ausgeblendet", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    zeile("sammlungen", '{"ausblenden": "nein"}', 1);
    expect(instanz().gesperrt).toEqual({ bibliotheken: false, sammlungen: true });
  });

  it("live: gespeicherte Zeile ersetzt den Abschnitt aus foyer.yaml (anzeigen und alleStreams zusammen)", () => {
    writeFileSync(yamlPfad, "live: { alleStreams: true }\n");
    expect(instanz().live).toEqual({ anzeigen: true, alleStreams: true });
    speichere("live", 0, { anzeigen: false, alleStreams: false });
    expect(instanz().live).toEqual({ anzeigen: false, alleStreams: false });
    expect(einstellungenZustand().abschnitte.live).toMatchObject({ aktiv: true, ungueltig: false, rev: 1 });
    schreibeEinstellung("live", 1, null, OWNER);
    expect(instanz().live).toEqual({ anzeigen: true, alleStreams: true });
  });

  it("ungültige Zeile `live`: Anzeige aus, auch wenn foyer.yaml sie einschaltet (fail closed); eine Zeile, die nur dem Namen nach passt, ebenso; Zurücksetzen hebt es auf", () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(yamlPfad, "live: { anzeigen: true, alleStreams: true }\nname: Aus YAML\n");
    speichere("allgemein", 0, { name: "Neu" });
    zeile("live", '{"anzeigen": "geheim"}', 1);
    const i = instanz();
    expect(i.live).toEqual({ anzeigen: false, alleStreams: false });
    expect(i.name).toBe("Neu"); // andere Abschnitte bleiben unberührt
    expect(i.gesperrt).toBeUndefined();
    expect(einstellungenZustand().abschnitte.live).toMatchObject({ aktiv: true, ungueltig: true, rev: 1 });
    expect(fehler).toHaveBeenCalledTimes(1);
    expect(String(fehler.mock.calls[0][0])).toBe('[settings] Stored section "live" is invalid, the now-playing display is off. Reset it in the settings page.');
    instanz();
    expect(fehler).toHaveBeenCalledTimes(1); // einmal je Revision
    for (const kaputt of ["kein json", '{"alleStreams": 1}', '{"anzeigen": true, "extra": 1}', "null"]) {
      zeile("live", kaputt, 2);
      expect(instanz().live, kaputt).toEqual({ anzeigen: false, alleStreams: false });
      zeile("live", null, 3);
      expect(instanz().live).toEqual({ anzeigen: true, alleStreams: true }); // zurückgesetzt: foyer.yaml gilt wieder
    }
  });

  it("ungültige Zeilen `allgemein`, `zuletzt`, `hinweise`: der Wert aus foyer.yaml gilt", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(yamlPfad, "name: Aus YAML\nzuletzt: { modus: gemischt }\nhinweise: { start: YAML }\n");
    zeile("allgemein", '{"name": 5}', 1);
    zeile("zuletzt", '{"modus": "chaos"}', 1);
    zeile("hinweise", "kein json", 1);
    const i = instanz();
    expect(i).toMatchObject({ name: "Aus YAML", zuletzt: { modus: "gemischt" }, hinweise: { start: "YAML" } });
    expect(i.gesperrt).toBeUndefined();
    const z = einstellungenZustand().abschnitte;
    expect([z.allgemein.ungueltig, z.zuletzt.ungueltig, z.hinweise.ungueltig]).toEqual([true, true, true]);
  });

  it("zu große Zeile gilt als ungültig; unbekannter Abschnitt (spätere Version) wird ignoriert", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    zeile("hinweise", JSON.stringify({ start: "x".repeat(70 * 1024) }), 1);
    zeile("zukunft", "{}", 1);
    expect(einstellungenZustand().abschnitte.hinweise.ungueltig).toBe(true);
  });

  it("Datenbank vorhanden, aber nicht lesbar: instanz() wirft (fail closed)", () => {
    mkdirSync(dirname(dbPfad), { recursive: true });
    writeFileSync(dbPfad, "das ist keine Datenbank, nur genug Text, damit SQLite sie als beschädigt ablehnt".repeat(20));
    expect(() => instanz()).toThrow();
  });

  it("foyer.yaml ungültig: instanz() wirft wie bisher", () => {
    writeFileSync(yamlPfad, "name: 5: kaputt: [");
    expect(() => instanz()).toThrow(/foyer\.yaml/);
  });
});

describe("pruefeAbschnitt", () => {
  it("gültig: Wert und JSON, leere Textfelder gelten als nicht gesetzt", () => {
    expect(pruefeAbschnitt("allgemein", { name: "  ", akzent: "#AABBCC" })).toEqual({ ok: true, wert: { akzent: "#aabbcc" }, json: '{"akzent":"#aabbcc"}' });
    expect(pruefeAbschnitt("hinweise", { start: "Hallo", hilfe: "" })).toMatchObject({ ok: true, wert: { start: "Hallo" } });
    expect(pruefeAbschnitt("zuletzt", { modus: "gemischt" })).toMatchObject({ ok: true });
    expect(pruefeAbschnitt("sammlungen", { ausblenden: [], oben: ["A"] })).toMatchObject({ ok: true });
  });

  it("ungültig: nur Feldpfade, nie Werte", () => {
    const r = pruefeAbschnitt("bibliotheken", [{ name: "Geheimer Titel", bis: 720 }, { kurz: "ohne Name" }]);
    expect(r).toEqual({ ok: false, felder: ["bibliotheken.0.bis", "bibliotheken.1.name"] });
    expect(JSON.stringify(r)).not.toContain("Geheim");
    expect(pruefeAbschnitt("bibliotheken", [{ name: "Geheimer Titel" }, { name: "Geheimer Titel" }])).toEqual({ ok: false, felder: ["bibliotheken.1.name"] });
    expect(pruefeAbschnitt("allgemein", { akzent: "rot" })).toEqual({ ok: false, felder: ["allgemein.akzent"] });
    expect(pruefeAbschnitt("allgemein", { name: "x".repeat(61) })).toEqual({ ok: false, felder: ["allgemein.name"] });
    expect(pruefeAbschnitt("zuletzt", { modus: "chaos" })).toEqual({ ok: false, felder: ["zuletzt.modus"] });
    expect(pruefeAbschnitt("hinweise", { start: "x", unbekannt: "y" })).toEqual({ ok: false, felder: ["hinweise"] });
    expect(pruefeAbschnitt("zuletzt", "kein Objekt")).toMatchObject({ ok: false });
  });

  it("Grenzen: ausblenden höchstens 500, oben höchstens 100, Größe höchstens 64 KiB", () => {
    const titel = (k: number) => Array.from({ length: k }, (_, i) => `T${i}`);
    expect(pruefeAbschnitt("sammlungen", { ausblenden: titel(500), oben: [] })).toMatchObject({ ok: true });
    expect(pruefeAbschnitt("sammlungen", { ausblenden: titel(501), oben: [] })).toEqual({ ok: false, felder: ["sammlungen.ausblenden"] });
    expect(pruefeAbschnitt("sammlungen", { ausblenden: [], oben: titel(100) })).toMatchObject({ ok: true });
    expect(pruefeAbschnitt("sammlungen", { ausblenden: [], oben: titel(101) })).toEqual({ ok: false, felder: ["sammlungen.oben"] });
    expect(pruefeAbschnitt("hinweise", { start: "x".repeat(70 * 1024) })).toEqual({ ok: false, felder: ["hinweise"] });
    const zyklus: Record<string, unknown> = {};
    zyklus.selbst = zyklus;
    expect(pruefeAbschnitt("hinweise", zyklus)).toEqual({ ok: false, felder: ["hinweise"] });
  });
});
