import { describe, expect, it, vi } from "vitest";
import { KEIN_FILTER } from "@/lib/inhaltsfilter";
import type { Session } from "./session";

/** Bibliotheken in der Fassade (Fixture-Modus, ohne Quellen): ausgeblendete nie, nichts ohne Freigabe, Anime nach Merkmal */
vi.mock("server-only", () => ({}));
const session = (libs: number[]): Session => ({ plexId: 7, name: "Test", libs, filter: KEIN_FILTER, admin: false });

vi.stubEnv("FOYER_DATA", "fixtures");
vi.stubEnv("NODE_ENV", "test");

describe("daten mit Bibliotheksliste", async () => {
  const { bibliothekenInfo } = await import("./bibliotheken");
  const daten = await import("./daten");
  const infos = (await bibliothekenInfo())!;
  const alle = infos.map((b) => b.id);
  const versteckt = infos.find((b) => b.ausblenden)!.id;
  const anime = infos.find((b) => b.merkmale.includes("anime"))!.id;

  it("ausgeblendete Bibliotheken fehlen für die Website, nur die Verwaltung (alle) sieht sie", async () => {
    expect((await daten.bibliotheken(session(alle))).data!.map((b) => b.id)).not.toContain(versteckt);
    expect((await daten.bibliotheken(session(alle), true)).data!.map((b) => b.id)).toContain(versteckt);
    expect((await daten.regale(session(alle))).data!.map((b) => b.id)).not.toContain(versteckt);
  });
  it("nur freigegebene Bibliotheken, in der Reihenfolge der Liste", async () => {
    const ids = (await daten.bibliotheken(session([anime, ...alle.slice(0, 2)]))).data!.map((b) => b.id);
    expect(ids.sort()).toEqual([anime, ...alle.slice(0, 2)].sort());
    expect((await daten.bibliotheken(session([]))).data).toEqual([]);
  });
  it("Bibliotheken tragen ihre Merkmale (für das Zeichen)", async () => {
    expect((await daten.bibliotheken(session([anime]))).data![0].merkmale).toContain("anime");
  });
  it("Sammlungen: ausgeblendet oder nicht freigegeben liefert nichts", async () => {
    expect((await daten.sammlungen(session(alle), versteckt)).data).toEqual([]);
    expect((await daten.sammlungen(session([]), alle[0])).data).toEqual([]);
  });
  it("Bestand: Anime nur mit Anime-Bibliothek", async () => {
    expect((await daten.bestand(session([anime]))).data!.anime).toBeGreaterThan(0);
    const ohne = infos.filter((b) => !b.merkmale.includes("anime") && !b.ausblenden).map((b) => b.id);
    expect((await daten.bestand(session(ohne))).data!.anime).toBeUndefined();
  });
  it("Statistik: Anime als eigene Art nur mit Anime-Bibliothek, nichts aus ausgeblendeten", async () => {
    const mit = await daten.statistikDu(session([...alle]), 365);
    const ohne = await daten.statistikDu(session([versteckt]), 365);
    expect(mit.data!.arten.length).toBeGreaterThan(0);
    expect(ohne.data!.arten).toEqual([]);
    expect(ohne.data!.serien).toEqual([]);
    expect(ohne.data!.filme).toEqual([]);
  });
});
