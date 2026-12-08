import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { KEIN_FILTER } from "@/lib/inhaltsfilter";
import type { Session } from "./session";

/** „Zuletzt hinzugefügt“ in der Fassade (Fixture-Modus; die Bibliotheksangaben kommen dort aus den Testdaten, `zuletzt.modus` aus FOYER_CONFIG): beide Modi, Reihenfolge, Entdoppelung, nie Ausgeblendetes oder Nichtfreigegebenes */
vi.mock("server-only", () => ({}));
vi.stubEnv("FOYER_DATA", "fixtures");
vi.stubEnv("NODE_ENV", "test");
const session = (libs: number[]): Session => ({ plexId: 7, name: "Test", libs, filter: KEIN_FILTER, admin: false });

const ordner = mkdtempSync(join(tmpdir(), "foyer-zuletzt-"));
afterAll(() => rmSync(ordner, { recursive: true, force: true }));

describe("zuletztHinzugefuegt", async () => {
  const { _resetInstanz } = await import("./instanz");
  const { bibliothekenInfo } = await import("./bibliotheken");
  const { zuletztHinzugefuegt } = await import("./daten");
  const infos = (await bibliothekenInfo())!;
  const alle = infos.map((b) => b.id);
  const id = (name: string) => infos.find((b) => b.name === name)!.id;
  const konfig = (yaml: string) => {
    const pfad = join(ordner, `foyer-${Math.random().toString(36).slice(2)}.yaml`);
    writeFileSync(pfad, yaml);
    vi.stubEnv("FOYER_CONFIG", pfad);
    _resetInstanz();
  };
  const reihen = async (libs: number[]) => (await zuletztHinzugefuegt(session(libs))).data!;

  it("Standard bibliotheken: je Film- und Serienbibliothek eine Reihe, in Listenreihenfolge, ausgeblendete nie", async () => {
    konfig("");
    const r = await reihen(alle);
    const erwartet = infos.filter((b) => !b.ausblenden && b.zuletzt && ["Filme", "Filme - 4K", "Filme - Archiv", "Serien", "Serien - Archiv", "Anime - Archiv", "Dokumentationen", "Dokumentationen - Serien"].includes(b.name)).map((b) => b.name);
    expect(r.map((x) => x.name)).toEqual(erwartet);
    for (const versteckt of infos.filter((b) => b.ausblenden)) expect(r.map((x) => x.name)).not.toContain(versteckt.name);
    expect(r.every((x) => x.titel.length > 0 && x.titel.length <= 20)).toBe(true);
  });
  it("nur freigegebene Bibliotheken, ohne Freigabe nichts", async () => {
    konfig("");
    expect((await reihen([id("Filme"), id("Serien")])).map((x) => x.name)).toEqual(["Filme", "Serien"]);
    expect(await reihen([])).toEqual([]);
    expect(await reihen([id("Musik")])).toEqual([]);
  });
  it("gemischt: eine Reihe Filme, eine Serien, streng nach Datum, derselbe Titel nur einmal", async () => {
    konfig("zuletzt: { modus: gemischt }\n");
    const r = await reihen(alle);
    expect(r.map((x) => [x.art, x.name])).toEqual([["movie", "Filme"], ["show", "Serien"]]);
    for (const x of r) {
      const keys = x.titel.map((k) => k.ratingKey);
      expect(new Set(keys).size).toBe(keys.length);
      expect(x.titel.length).toBeGreaterThan(1);
    }
    // „Metropolis“ liegt in Filme und Filme - 4K (gleiche GUID): einmal, mit dem neueren Eintrag aus 4K
    expect(r[0].titel.filter((k) => k.titel === "Metropolis").map((k) => k.ratingKey)).toEqual(["71024"]);
    // dieselbe Serie in Serien und Serien - Archiv
    expect(r[1].titel.filter((k) => k.titel === "Les Vampires")).toHaveLength(1);
  });
  it("gemischt: nur freigegebene Bibliotheken fließen ein", async () => {
    konfig("zuletzt: { modus: gemischt }\n");
    const ohne4k = await reihen([id("Filme - Archiv"), id("Dokumentationen")]);
    expect(ohne4k).toHaveLength(1);
    expect(ohne4k[0].titel.some((k) => k.ratingKey === "71024")).toBe(false);
    const nur4k = await reihen([id("Filme - 4K")]);
    expect(nur4k[0].titel.some((k) => k.ratingKey === "71024")).toBe(true);
  });
  it("Fixtures zeigen beide Modi: gemischt hat weniger Reihen als bibliotheken", async () => {
    konfig("");
    const viele = (await reihen(alle)).length;
    konfig("zuletzt: { modus: gemischt }\n");
    expect((await reihen(alle)).length).toBe(2);
    expect(viele).toBeGreaterThan(2);
  });
});
