import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEIN_FILTER } from "@/lib/inhaltsfilter";
import type { Roh } from "@/lib/sammlungen";
import type { Meta } from "./plex";
import type { Session } from "./session";

/**
 * Wirkung gespeicherter Einstellungen in der Fassade: Sammlungen (ausblenden, oben), Bibliotheksliste (Plex und Testdaten), Fail-closed.
 * Plex gemockt, die Fassade, Sichtbarkeit und die echte Speicherung (SQLite) laufen.
 */
let rohListe: Roh[] = [];
vi.mock("./plex", () => ({
  sektionen: async () => ({ ok: true, data: [{ id: 1, name: "Filme", typ: "movie" }, { id: 2, name: "Neu in Plex", typ: "show" }], stand: "x" }),
  machineId: async () => "srv",
  sammlungenVon: async () => ({ ok: true, data: rohListe, stand: "x" }),
}));
const roh = (titel: string, anzahl = 4): Roh => ({ ratingKey: titel, titel, sortTitel: titel, anzahl, typ: "movie", bibliothek: "Filme" });
const session: Session = { plexId: 7, name: "Test", libs: [1, 2], filter: KEIN_FILTER, admin: false };

const ordner = mkdtempSync(join(tmpdir(), "foyer-wirkung-"));
let n = 0;
const { _resetInstanz } = await import("./instanz");
const { schliesseNutzerDb, schreibeEinstellung } = await import("./nutzer");
const { sammlungen } = await import("./daten");
const { bibliothekenInfo } = await import("./bibliotheken");
const { metaVerborgen } = await import("./sichtbarkeit");
const speichere = (a: string, wert: unknown) => schreibeEinstellung(a, 0, JSON.stringify(wert), 1);
const titel = async () => (await sammlungen(session, 1)).data?.map((c) => c.titel);

beforeEach(() => {
  vi.stubEnv("FOYER_DB_PATH", join(ordner, `t${n++}`, "guide.db"));
  vi.stubEnv("FOYER_CONFIG", join(ordner, "foyer.yaml"));
  vi.stubEnv("FOYER_DATA", "");
  writeFileSync(join(ordner, "foyer.yaml"), "");
  rohListe = ["Zebra", "alpha", "Mitte", "Technik", "Beta"].map((t) => roh(t));
  _resetInstanz();
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

describe("Sammlungen: oben", () => {
  it("ohne Einstellung alphabetisch (Groß-/Kleinschreibung egal)", async () => {
    expect(await titel()).toEqual(["alpha", "Beta", "Mitte", "Technik", "Zebra"]);
  });

  it("angepinnte vorn in der gespeicherten Reihenfolge, dann alphabetisch; Schreibweise egal", async () => {
    speichere("sammlungen", { ausblenden: [], oben: ["ZEBRA", "mitte"] });
    expect(await titel()).toEqual(["Zebra", "Mitte", "alpha", "Beta", "Technik"]);
  });

  it("ausgeblendet schlägt angepinnt", async () => {
    speichere("sammlungen", { ausblenden: ["zebra"], oben: ["Zebra", "Mitte"] });
    expect(await titel()).toEqual(["Mitte", "alpha", "Beta", "Technik"]);
  });

  it("foyer.yaml kennt `oben` ebenfalls; die Oberfläche ersetzt den Abschnitt", async () => {
    writeFileSync(join(ordner, "foyer.yaml"), "sammlungen: { oben: [Beta] }\n");
    _resetInstanz();
    expect((await titel())?.[0]).toBe("Beta");
    speichere("sammlungen", { ausblenden: [], oben: ["Technik"] });
    expect((await titel())?.[0]).toBe("Technik");
  });

  it("eine Änderung wirkt bei der nächsten Anfrage, ohne Neustart", async () => {
    expect((await titel())?.[0]).toBe("alpha");
    speichere("sammlungen", { ausblenden: ["alpha"], oben: [] });
    expect((await titel())?.[0]).toBe("Beta");
  });
});

describe("Sammlungen: ungültige gespeicherte Zeile (fail closed)", () => {
  it("alle Sammlungen ausgeblendet, auch im Bild-Proxy; Ausblenden-Abschnitt aus foyer.yaml reicht nicht zum Aufheben", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = (await import("node:sqlite")).DatabaseSync;
    await sammlungen(session, 1); // legt keine Datei an; Zeile unten schreibt über Foyers Verbindung
    speichere("zuletzt", { modus: "bibliotheken" });
    const db = new d(join(ordner, `t${n - 1}`, "guide.db"));
    db.exec(`insert into einstellungen values ('sammlungen', '{"oben": 5}', 1, 'x', 1)`);
    db.close();
    expect(await titel()).toEqual([]);
    const m: Meta = { bibliothek: 1, typ: "collection", titelKey: "7", anzahl: 4, titel: "Beliebige Sammlung", jahr: null, summary: null, thumb: null, art: null, bewertungen: [] };
    expect(await metaVerborgen(m, KEIN_FILTER)).toBe(true);
  });
});

describe("Bibliotheksliste aus der Oberfläche", () => {
  it("die gespeicherte Liste ersetzt die YAML; neue Plex-Bibliotheken ohne Eintrag bekommen die Standardwerte und stehen hinten", async () => {
    writeFileSync(join(ordner, "foyer.yaml"), "bibliotheken: [{ name: Filme, standard: true }]\n");
    speichere("bibliotheken", [{ name: "Neu in Plex", kurz: "Eins", standard: false, merkmale: [], ausblenden: false }]);
    const infos = (await bibliothekenInfo())!;
    // Reihenfolge der Liste zuerst („Neu in Plex“), dann die übrigen in Plex-Reihenfolge („Filme“, jetzt ohne Eintrag und mit Standardwerten)
    expect(infos.map((b) => [b.name, b.kurz, b.standard, b.karussell, b.ausblenden])).toEqual([["Neu in Plex", "Eins", false, true, false], ["Filme", undefined, false, true, false]]);
  });

  it("neue Plex-Bibliothek, die in der gespeicherten Liste fehlt: Standardwerte, ganz hinten, nicht ausgeblendet", async () => {
    speichere("bibliotheken", [{ name: "Filme", standard: true, ausblenden: true, merkmale: [] }]);
    const infos = (await bibliothekenInfo())!;
    expect(infos.map((b) => b.name)).toEqual(["Filme", "Neu in Plex"]);
    expect(infos.map((b) => b.ausblenden)).toEqual([true, false]);
  });

  it("ungültige gespeicherte Liste: alle Bibliotheken ausgeblendet", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    speichere("zuletzt", { modus: "gemischt" });
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(ordner, `t${n - 1}`, "guide.db"));
    db.exec(`insert into einstellungen values ('bibliotheken', '[{"name": 5}]', 1, 'x', 1)`);
    db.close();
    const infos = (await bibliothekenInfo())!;
    expect(infos.length).toBe(2);
    expect(infos.every((b) => b.ausblenden)).toBe(true);
    const { sichtbare } = await import("./bibliotheken");
    expect(await sichtbare(session)).toEqual([]);
  });
});

describe("Testdaten (Fixture-Modus): Überschreibungen wirken, nichts bleibt hängen", () => {
  it("die feste Fixture-Liste gilt, bis die Oberfläche `bibliotheken` überschreibt; danach wirkt die Änderung sofort, auch beim Zurücksetzen", async () => {
    vi.stubEnv("FOYER_DATA", "fixtures");
    vi.stubEnv("NODE_ENV", "test");
    const vorher = (await bibliothekenInfo())!;
    expect(vorher.length).toBeGreaterThan(5);
    const filme = vorher.find((b) => b.name === "Filme")!;
    expect(filme.ausblenden).toBe(false);
    // gespeichert: nur „Filme“ ausgeblendet; alle anderen Fixture-Bibliotheken haben dann keinen Eintrag mehr
    schreibeEinstellung("bibliotheken", 0, JSON.stringify([{ name: "Filme", ausblenden: true, standard: false, merkmale: [] }]), 1);
    const nachher = (await bibliothekenInfo())!;
    expect(nachher.find((b) => b.name === "Filme")!.ausblenden).toBe(true);
    expect(nachher.find((b) => b.name === "Serien")!.standard).toBe(false); // der Fixture-Eintrag (standard: true) gilt nicht mehr
    expect(nachher[0].name).toBe("Filme");
    schreibeEinstellung("bibliotheken", 1, null, 1);
    const zurueck = (await bibliothekenInfo())!;
    expect(zurueck.map((b) => [b.name, b.standard, b.ausblenden])).toEqual(vorher.map((b) => [b.name, b.standard, b.ausblenden]));
  });
});

describe("Ausgeblendete Sammlungen: Schlüsselmenge je Revision", () => {
  it("gilt in sammlungAusgeblendet (Schreibweise egal) und wird mit dem Speichern neu gebaut", async () => {
    const { instanz } = await import("./instanz");
    const { sammlungAusgeblendet } = await import("./sichtbarkeit");
    expect(sammlungAusgeblendet("Zebra")).toBe(false);
    speichere("sammlungen", { ausblenden: ["  ZEBRA ", "Mitte"], oben: [] });
    const i = instanz();
    expect(sammlungAusgeblendet("zebra", i)).toBe(true);
    expect(sammlungAusgeblendet("Alpha", i)).toBe(false);
    // ohne Übergabe wird `instanz()` selbst geholt; dasselbe Objekt bis zur nächsten Revision, die Menge wird nicht neu gerechnet
    expect(instanz()).toBe(i);
    expect(sammlungAusgeblendet("Mitte")).toBe(true);
  });
  it("ungültige Zeile: alle Sammlungen ausgeblendet", async () => {
    const { instanz } = await import("./instanz");
    const { sammlungAusgeblendet } = await import("./sichtbarkeit");
    speichere("sammlungen", { kaputt: true });
    expect(sammlungAusgeblendet("Alpha", instanz())).toBe(true);
  });
});
