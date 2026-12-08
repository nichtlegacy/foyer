import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Sektion } from "@/lib/bibliotheken";

vi.mock("server-only", () => ({}));
let plexAntwort: { ok: boolean; data?: Sektion[]; stand?: string; fehler?: string } = { ok: true, data: [], stand: "x" };
vi.mock("./plex", () => ({ sektionen: async () => plexAntwort }));

const lib = (id: number, name: string, typ: Sektion["typ"] = "movie"): Sektion => ({ id, name, typ });

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  plexAntwort = { ok: true, data: [lib(1, "Filme"), lib(2, "Serien", "show"), lib(3, "Clips")], stand: "x" };
});

describe("bibliothekenQuelle mit Plex und foyer.yaml", () => {
  it("ohne foyer.yaml: Standards aus Plex", async () => {
    vi.stubEnv("FOYER_DATA", "");
    vi.stubEnv("FOYER_CONFIG", "/nicht/vorhanden/foyer.yaml");
    const { bibliothekenQuelle } = await import("./bibliotheken");
    const q = await bibliothekenQuelle();
    expect(q.ok).toBe(true);
    expect(q.data!.map((b) => [b.id, b.karussell, b.standard, b.ausblenden])).toEqual([[1, true, false, false], [2, true, false, false], [3, true, false, false]]);
  });

  it("mit foyer.yaml: Zuordnung über den Titel, unbekannte Einträge ignoriert und einmal ohne Namen gemeldet", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const datei = join(mkdtempSync(join(tmpdir(), "foyer-")), "foyer.yaml");
    writeFileSync(datei, "bibliotheken:\n  - { name: Clips, ausblenden: true }\n  - { name: Geheimer Name, standard: true }\n  - { name: Filme, standard: true, merkmale: [4k] }\n");
    vi.stubEnv("FOYER_DATA", "");
    vi.stubEnv("FOYER_CONFIG", datei);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { bibliothekenInfo, sichtbare, zugang } = await import("./bibliotheken");
    const liste = (await bibliothekenInfo())!;
    expect(liste.map((b) => b.id)).toEqual([3, 1, 2]); // YAML-Reihenfolge zuerst
    expect(liste.find((b) => b.id === 1)).toMatchObject({ standard: true, merkmale: ["4k"] });
    // freigegeben ist nur, was in libs steht; ausgeblendet nie
    expect((await sichtbare({ libs: [1, 3, 99] })).map((b) => b.id)).toEqual([1]);
    expect(await zugang({ libs: [1, 3] })).toEqual({ merkmale: ["4k"], standard: true, namen: ["Filme"] });
    expect(await zugang(null)).toBeUndefined();
    await bibliothekenInfo();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("bibliotheken.1");
    expect(JSON.stringify(warn.mock.calls)).not.toContain("Geheimer Name");
  });

  it("Plex nicht erreichbar und kein Stand: keine Liste, nichts sichtbar", async () => {
    vi.stubEnv("FOYER_DATA", "");
    vi.stubEnv("FOYER_CONFIG", "/nicht/vorhanden/foyer.yaml");
    plexAntwort = { ok: false, fehler: "Plex nicht erreichbar" };
    const { bibliothekenInfo, sichtbare } = await import("./bibliotheken");
    expect(await bibliothekenInfo()).toBeNull();
    expect(await sichtbare({ libs: [1, 2] })).toEqual([]);
  });

  it("veralteter Stand bleibt nutzbar", async () => {
    vi.stubEnv("FOYER_DATA", "");
    vi.stubEnv("FOYER_CONFIG", "/nicht/vorhanden/foyer.yaml");
    plexAntwort = { ok: false, fehler: "Plex nicht erreichbar", data: [lib(1, "Filme")], stand: "alt" };
    const { bibliothekenQuelle } = await import("./bibliotheken");
    const q = await bibliothekenQuelle();
    expect(q.ok).toBe(false);
    expect(q.data!.map((b) => b.id)).toEqual([1]);
  });
});

describe("Fixture-Modus", () => {
  it("läuft ohne Plex; die Angaben in den Fixtures passen alle zu einer Bibliothek und liefern Merkmale", async () => {
    vi.stubEnv("FOYER_DATA", "fixtures");
    vi.stubEnv("NODE_ENV", "test");
    plexAntwort = { ok: false, fehler: "darf nicht abgefragt werden" };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { bibliothekenInfo } = await import("./bibliotheken");
    const liste = (await bibliothekenInfo())!;
    expect(warn).not.toHaveBeenCalled(); // kein YAML-Eintrag ohne Plex-Bibliothek
    expect(liste.length).toBeGreaterThan(5);
    expect(liste.some((b) => b.merkmale.includes("4k"))).toBe(true);
    expect(liste.some((b) => b.merkmale.includes("anime"))).toBe(true);
    expect(liste.some((b) => b.standard)).toBe(true);
    expect(liste.some((b) => b.ausblenden)).toBe(true);
  });
});
