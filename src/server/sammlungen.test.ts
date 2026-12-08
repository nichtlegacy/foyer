import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEIN_FILTER } from "@/lib/inhaltsfilter";
import type { Roh } from "@/lib/sammlungen";
import type { Session } from "./session";

const sektionenListe = [
  { id: 1, name: "Filme", typ: "movie" as const },
  { id: 5, name: "Filme - 4K", typ: "movie" as const },
  { id: 2, name: "Serien", typ: "show" as const },
];
const roh = (titel: string, sort: string, bibliothek: string, extra: Partial<Roh> = {}): Roh => ({ ratingKey: titel, titel, sortTitel: sort, anzahl: 4, typ: "movie", bibliothek, ...extra });
const proBibliothek: Record<number, Roh[]> = {
  1: [roh("Batman", "!040_Batman", "Filme"), roh("Keanu Reeves", "!Z_Keanu Reeves", "Filme")],
  5: [roh("Alien / Predator", "!040_Alien / Predator", "Filme - 4K")],
  2: [roh("Star Trek", "!040_Star Trek", "Serien", { typ: "show" })],
};
const abgefragt: number[] = [];

vi.mock("./plex", () => ({
  sektionen: async () => ({ ok: true, data: sektionenListe, stand: "x" }),
  machineId: async () => "srv",
  sammlungenVon: async (lib: { id: number }) => {
    abgefragt.push(lib.id);
    return { ok: true, data: proBibliothek[lib.id], stand: "x" };
  },
}));

const session = (libs: number[]): Session => ({ plexId: 7, name: "Test", libs, filter: KEIN_FILTER, admin: false });
const titel = (l: { ratingKey: string }[]) => l.map((c) => c.ratingKey).sort();

beforeEach(() => {
  abgefragt.length = 0;
  vi.stubEnv("FOYER_DATA", "");
});

describe("daten.sammlungen: eine Bibliothek, flache Liste, nur mit Freigabe", () => {
  it("Filme: nur die Bibliothek Filme, 4K und Serien werden nicht abgefragt", async () => {
    const { sammlungen } = await import("./daten");
    const q = await sammlungen(session([1, 2, 5, 99]), 1);
    expect(abgefragt).toEqual([1]);
    expect(q.ok && titel(q.data)).toEqual(["Batman", "Keanu Reeves"]);
    const c = q.data!.find((x) => x.ratingKey === "Batman")!;
    expect(c.poster).toBe("/img/Batman/poster?w=300");
    expect(c.href).toBe("https://app.plex.tv/desktop/#!/server/srv/details?key=%2Flibrary%2Fcollections%2FBatman");
    expect(JSON.stringify(q)).not.toMatch(/X-Plex-Token|32400/);
  });

  it("Serien: nur die Bibliothek Serien", async () => {
    const { sammlungen } = await import("./daten");
    const q = await sammlungen(session([1, 2]), 2);
    expect(abgefragt).toEqual([2]);
    expect(q.ok && titel(q.data)).toEqual(["Star Trek"]);
  });

  it("ohne Freigabe der Bibliothek: nichts abgefragt, keine Sammlungen", async () => {
    const { sammlungen } = await import("./daten");
    const q = await sammlungen(session([5]), 1);
    expect(abgefragt).toEqual([]);
    expect(q.data).toEqual([]);
  });
});
