import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "./session";

/**
 * Die Schreibkette der Einstellungsaktionen (docs/security-design.md): Sitzung, frischer Owner-Nachweis, Origin, Schalter, Limit,
 * Größe, Prüfung, Revision, Log ohne Werte, refresh(). Quellen (Sitzung, plex.tv, Header) gemockt, die Regeln und die Datenbank echt.
 */
const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh: () => refresh() }));
let kopf: Record<string, string> = {};
vi.mock("next/headers", () => ({ headers: async () => new Headers(kopf) }));
let sitzung: Session | null = null;
vi.mock("./session", () => ({ getSession: async () => sitzung }));
/** Der strenge Stand: frisch oder gar nicht; der gewöhnliche Stand (veraltet erlaubt) hat dagegen immer Daten */
let streng: { ok: boolean; data?: { adminId: number } } = { ok: true, data: { adminId: 1 } };
/** Liefert Plex gerade einen frischen Stand der Bibliotheken? Der gewöhnliche (bis 1 h alt) ist immer da */
let plexFrisch = true;
vi.mock("./plex", () => ({
  freigabenStreng: async () => streng,
  freigaben: async () => ({ ok: false, data: { adminId: 1, nutzer: {}, filter: {} }, fehler: "veraltet" }),
  sektionen: async () => ({ ok: true, data: [], stand: "x" }),
  sektionenFrisch: async () => (plexFrisch ? { ok: true, data: [], stand: "x" } : { ok: false, fehler: "Plex antwortet nicht" }),
  sammlungenVon: async () => ({ ok: true, data: [], stand: "x" }),
}));
vi.mock("./tautulli", () => ({ bibliothekZahlen: async () => ({ ok: true, data: {}, stand: "x" }) }));

const ordner = mkdtempSync(join(tmpdir(), "foyer-aktionen-"));
let n = 0;
let dbPfad: string;
const { speichere, setzeZurueck } = await import("@/app/admin/einstellungen/actions");
const { einstellungenStand } = await import("./einstellungen");
const { _resetInstanz, instanz } = await import("./instanz");
const { schliesseNutzerDb } = await import("./nutzer");

const OWNER = 1;
const owner = (o: Partial<Session> = {}): Session => ({ plexId: OWNER, name: "Owner", libs: [1], filter: { movie: { ohne: [], gesperrt: false }, show: { ohne: [], gesperrt: false }, artist: { ohne: [], gesperrt: false } }, admin: true, ...o });
const ORIGIN = "https://guide.example";

beforeEach(() => {
  dbPfad = join(ordner, `t${n++}`, "guide.db");
  vi.stubEnv("FOYER_DB_PATH", dbPfad);
  vi.stubEnv("FOYER_CONFIG", join(ordner, "foyer.yaml"));
  vi.stubEnv("FOYER_PUBLIC_URL", ORIGIN);
  vi.stubEnv("FOYER_SETTINGS_UI", "");
  vi.stubEnv("FOYER_DATA", "");
  writeFileSync(join(ordner, "foyer.yaml"), "");
  _resetInstanz();
  refresh.mockClear();
  kopf = { origin: ORIGIN, host: "guide.example" };
  sitzung = owner();
  streng = { ok: true, data: { adminId: OWNER } };
  plexFrisch = true;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  schliesseNutzerDb();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

const neu = (name = "Neu") => speichere("allgemein", 0, { name });
/** Wurde nichts gespeichert? (ohne die Datei anzulegen: instanz() liest sonst nur) */
const unveraendert = () => {
  _resetInstanz();
  expect(instanz().name).toBe("Foyer");
  expect(refresh).not.toHaveBeenCalled();
};

describe("Einstellungen: Zugang", () => {
  it("ohne Sitzung: gesperrt, nichts gespeichert", async () => {
    sitzung = null;
    expect(await neu()).toEqual({ ok: false, grund: "gesperrt" });
    unveraendert();
  });

  it("Gast (kein Admin): gesperrt", async () => {
    sitzung = owner({ plexId: 2, admin: false });
    expect(await neu()).toEqual({ ok: false, grund: "gesperrt" });
    unveraendert();
  });

  it("Admin-Flag der Sitzung, aber Owner-Nachweis fehlt (plex.tv antwortet nicht, kein frischer Stand): abgelehnt", async () => {
    streng = { ok: false };
    expect(await neu()).toEqual({ ok: false, grund: "fehler" });
    unveraendert();
  });

  it("Owner-Nachweis nicht frisch: der gewöhnliche (veraltete) Stand genügt nicht, nur der strenge", async () => {
    // `freigaben` im Mock hat Daten mit passender Owner-ID, aber { ok: false }: genau der Stand nach einem Quellenfehler
    streng = { ok: false };
    expect(await setzeZurueck("allgemein", 0)).toMatchObject({ ok: false });
    expect(await neu()).toMatchObject({ ok: false });
    unveraendert();
  });

  it("Admin-Flag, aber die Plex-ID ist nicht die des Owners: gesperrt", async () => {
    sitzung = owner({ plexId: 5 });
    expect(await neu()).toEqual({ ok: false, grund: "gesperrt" });
    unveraendert();
  });
});

describe("Einstellungen: Origin", () => {
  it("kein Origin-Header: abgelehnt (Next lässt so eine Anfrage sonst durch)", async () => {
    kopf = { host: "guide.example" };
    expect(await neu()).toEqual({ ok: false, grund: "gesperrt" });
    unveraendert();
  });

  it("fremder, `null` und kaputter Origin: abgelehnt; auch gleicher Host mit anderem Schema oder Port", async () => {
    for (const origin of ["https://boese.example", "null", "kein url", "http://guide.example", "https://guide.example:8443", "https://guide.example.boese.example"]) {
      kopf = { origin, host: "guide.example" };
      expect(await neu(), origin).toEqual({ ok: false, grund: "gesperrt" });
    }
    unveraendert();
  });

  it("der Origin aus FOYER_PUBLIC_URL genügt, unabhängig vom Host-Header (Reverse Proxy)", async () => {
    kopf = { origin: ORIGIN, host: "intern:3000" };
    expect(await neu()).toMatchObject({ ok: true });
  });

  it("ohne gültige FOYER_PUBLIC_URL ist Schreiben geschlossen, außer in der Testumgebung (dort Host der Anfrage)", async () => {
    vi.stubEnv("FOYER_PUBLIC_URL", "");
    expect(await neu()).toEqual({ ok: false, grund: "gesperrt" });
    vi.stubEnv("FOYER_DATA", "fixtures");
    vi.stubEnv("NODE_ENV", "development");
    kopf = { origin: "http://192.168.1.5:3310", host: "192.168.1.5:3310" };
    expect(await neu()).toMatchObject({ ok: true });
    kopf = { origin: "http://boese.example", host: "192.168.1.5:3310" };
    expect(await neu("Zweiter")).toEqual({ ok: false, grund: "gesperrt" });
  });
});

describe("Einstellungen: Schalter und Limit", () => {
  it("FOYER_SETTINGS_UI=false: Schreiben und Zurücksetzen gesperrt, Gespeichertes gilt weiter", async () => {
    expect(await neu("Gespeichert")).toMatchObject({ ok: true });
    vi.stubEnv("FOYER_SETTINGS_UI", "false");
    expect(await speichere("allgemein", 1, { name: "Zweiter" })).toEqual({ ok: false, grund: "gesperrt" });
    expect(await setzeZurueck("allgemein", 1)).toEqual({ ok: false, grund: "gesperrt" });
    expect(instanz().name).toBe("Gespeichert");
    expect(einstellungenStand().schreibbar).toBe(false);
    vi.stubEnv("FOYER_SETTINGS_UI", "true");
    expect(einstellungenStand().schreibbar).toBe(true);
  });

  it("ein ungültiger Wert für FOYER_SETTINGS_UI sperrt (fail closed)", async () => {
    vi.stubEnv("FOYER_SETTINGS_UI", "vielleicht");
    expect(await neu()).toEqual({ ok: false, grund: "gesperrt" });
  });

  it("gemeinsames Limit je Owner über alle Aktionen: 30, dann `limit`; ein anderer Owner ist unberührt", async () => {
    // Die Uhr steht, sonst füllt ein langsamer Lauf das Kontingent zwischendurch wieder auf
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    sitzung = owner({ plexId: 900 });
    streng = { ok: true, data: { adminId: 900 } };
    let rev = 0;
    for (let i = 0; i < 29; i++) {
      const r = await speichere("zuletzt", rev, { modus: i % 2 ? "gemischt" : "bibliotheken" });
      expect(r.ok).toBe(true);
      if (r.ok) rev = r.rev;
    }
    expect((await setzeZurueck("zuletzt", rev)).ok).toBe(true);
    expect(await speichere("zuletzt", rev + 1, { modus: "gemischt" })).toEqual({ ok: false, grund: "limit" });
    expect(await setzeZurueck("zuletzt", rev + 1)).toEqual({ ok: false, grund: "limit" });
    sitzung = owner({ plexId: 901 });
    streng = { ok: true, data: { adminId: 901 } };
    expect(await speichere("hinweise", 0, { start: "x" })).toMatchObject({ ok: true });
  });
});

describe("Einstellungen: Eingabe", () => {
  it("ungültig: Feldpfade statt Werte, nichts gespeichert, kein refresh", async () => {
    const r = await speichere("bibliotheken", 0, [{ name: "Geheimer Titel", bis: 720 }] as never);
    expect(r).toEqual({ ok: false, grund: "ungueltig", felder: ["bibliotheken.0.bis"] });
    expect(JSON.stringify(r)).not.toContain("Geheim");
    unveraendert();
  });

  it("unbekannter Abschnitt, ungültige Revision, falscher Typ: ungültig", async () => {
    expect(await speichere("gibtsnicht" as never, 0, {} as never)).toMatchObject({ ok: false, grund: "ungueltig" });
    expect(await speichere("allgemein", -1, {})).toMatchObject({ ok: false, grund: "ungueltig" });
    expect(await speichere("allgemein", 1.5, {})).toMatchObject({ ok: false, grund: "ungueltig" });
    expect(await speichere("allgemein", "0" as never, {})).toMatchObject({ ok: false, grund: "ungueltig" });
    expect(await speichere("allgemein", 0, "text" as never)).toMatchObject({ ok: false, grund: "ungueltig" });
    unveraendert();
  });

  it("zu groß (über 64 KiB): ungültig", async () => {
    expect(await speichere("hinweise", 0, { start: "x".repeat(70 * 1024) })).toEqual({ ok: false, grund: "ungueltig", felder: ["hinweise"] });
    unveraendert();
  });

  it("Bibliotheken ohne frischen Stand aus Plex (Ausfall, offener Tab): nicht gespeichert; Zurücksetzen und andere Abschnitte gehen weiter", async () => {
    expect(await speichere("bibliotheken", 0, [{ name: "Filme" }] as never)).toEqual({ ok: true, rev: 1 });
    plexFrisch = false;
    expect(await speichere("bibliotheken", 1, [{ name: "Filme", ausblenden: true }] as never)).toEqual({ ok: false, grund: "quelle" });
    expect(instanz().bibliotheken).toEqual([expect.objectContaining({ name: "Filme", ausblenden: false })]);
    // ein ungültiger Wert bleibt „ungültig“, mit Feldpfad
    expect(await speichere("bibliotheken", 1, [{ name: "Filme", bis: 720 }] as never)).toMatchObject({ ok: false, grund: "ungueltig" });
    expect(await speichere("zuletzt", 0, { modus: "gemischt" })).toEqual({ ok: true, rev: 1 });
    // Zurücksetzen ist der Ausweg aus einer ungültigen Liste und braucht Plex nicht
    expect(await setzeZurueck("bibliotheken", 1)).toEqual({ ok: true, rev: 2 });
    // Testdaten haben kein Plex
    vi.stubEnv("FOYER_DATA", "fixtures");
    kopf = { origin: "http://localhost:3310", host: "localhost:3310" };
    vi.stubEnv("FOYER_PUBLIC_URL", "");
    expect(await speichere("bibliotheken", 2, [{ name: "Filme" }] as never)).toMatchObject({ ok: true });
  });

  it("Konflikt: veraltete Revision schreibt nichts", async () => {
    expect(await neu("Eins")).toEqual({ ok: true, rev: 1 });
    expect(await speichere("allgemein", 0, { name: "Zwei" })).toEqual({ ok: false, grund: "konflikt" });
    expect(await setzeZurueck("allgemein", 0)).toEqual({ ok: false, grund: "konflikt" });
    expect(instanz().name).toBe("Eins");
  });
});

describe("Einstellungen: Erfolg", () => {
  it("speichert, wirkt sofort in instanz() und im Stand, ruft refresh() und loggt nur den Abschnitt", async () => {
    expect(await speichere("allgemein", 0, { name: "Geheimer Name", akzent: "#ff8800" })).toEqual({ ok: true, rev: 1 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(instanz()).toMatchObject({ name: "Geheimer Name", akzent: "#ff8800" });
    const s = einstellungenStand().allgemein;
    expect(s).toMatchObject({ quelle: "oberflaeche", rev: 1, wirksam: { name: "Geheimer Name", akzent: "#ff8800" }, yaml: { name: "Foyer", akzent: null } });
    expect(s.geaendert).toMatch(/^\d{4}-\d\d-\d\dT/);
    const log = JSON.stringify([(console.info as ReturnType<typeof vi.fn>).mock.calls, (console.error as ReturnType<typeof vi.fn>).mock.calls]);
    expect(log).toContain("[settings] allgemein changed");
    expect(log).not.toContain("Geheimer Name");
  });

  it("Zurücksetzen: foyer.yaml gilt wieder, die Revision zählt weiter", async () => {
    await neu("Eins");
    expect(await setzeZurueck("allgemein", 1)).toEqual({ ok: true, rev: 2 });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(einstellungenStand().allgemein).toMatchObject({ quelle: "yaml", rev: 2, wirksam: { name: "Foyer" } });
    expect(String((console.info as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0])).toBe("[settings] allgemein reset");
  });

  it("live: speichert beide Schalter, wirkt sofort, loggt nur den Abschnitt; Zurücksetzen bringt foyer.yaml zurück", async () => {
    expect(instanz().live).toEqual({ anzeigen: true, alleStreams: false });
    expect(await speichere("live", 0, { anzeigen: false, alleStreams: false })).toEqual({ ok: true, rev: 1 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(instanz().live).toEqual({ anzeigen: false, alleStreams: false });
    expect(einstellungenStand().live).toMatchObject({ quelle: "oberflaeche", rev: 1, wirksam: { anzeigen: false, alleStreams: false }, yaml: { anzeigen: true, alleStreams: false } });
    expect(await speichere("live", 1, { anzeigen: true, alleStreams: true })).toEqual({ ok: true, rev: 2 });
    expect(instanz().live).toEqual({ anzeigen: true, alleStreams: true });
    expect(await setzeZurueck("live", 2)).toEqual({ ok: true, rev: 3 });
    expect(einstellungenStand().live).toMatchObject({ quelle: "yaml", rev: 3, wirksam: { anzeigen: true, alleStreams: false } });
    const log = (console.info as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(log).toEqual(["[settings] live changed", "[settings] live changed", "[settings] live reset"]);
  });

  it("live: ungültige Eingabe nennt nur den Pfad und speichert nichts", async () => {
    expect(await speichere("live", 0, { anzeigen: "nein" } as never)).toEqual({ ok: false, grund: "ungueltig", felder: ["live.anzeigen"] });
    expect(refresh).not.toHaveBeenCalled();
    expect(instanz().live).toEqual({ anzeigen: true, alleStreams: false });
  });

  it("live: bei FOYER_SETTINGS_UI=false gesperrt, Gespeichertes gilt weiter", async () => {
    await speichere("live", 0, { anzeigen: false, alleStreams: false });
    vi.stubEnv("FOYER_SETTINGS_UI", "false");
    expect(await speichere("live", 1, { anzeigen: true, alleStreams: true })).toEqual({ ok: false, grund: "gesperrt" });
    expect(await setzeZurueck("live", 1)).toEqual({ ok: false, grund: "gesperrt" });
    expect(instanz().live.anzeigen).toBe(false);
  });

  it("Datenbank nicht beschreibbar: `fehler` statt Absturz", async () => {
    vi.stubEnv("FOYER_DB_PATH", ordner); // ein Verzeichnis
    schliesseNutzerDb();
    _resetInstanz();
    expect(await neu()).toEqual({ ok: false, grund: "fehler" });
    expect(refresh).not.toHaveBeenCalled();
  });
});
