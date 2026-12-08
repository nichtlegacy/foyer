import { describe, expect, it, vi } from "vitest";
import { KEIN_FILTER } from "@/lib/inhaltsfilter";
import type { Roh } from "@/lib/sammlungen";
import type { Meta } from "./plex";
import type { Session } from "./session";

vi.mock("server-only", () => ({}));
vi.mock("./instanz", async (orig) => {
  const mod = await orig<typeof import("./instanz")>();
  return { ...mod, instanz: () => mod.parseInstanz("sammlungen: { ausblenden: ['1080p Movies', Technik] }") };
});

const roh = (titel: string): Roh => ({ ratingKey: titel, titel, sortTitel: titel, anzahl: 4, typ: "movie", bibliothek: "Filme" });
vi.mock("./plex", () => ({
  sektionen: async () => ({ ok: true, data: [{ id: 1, name: "Filme", typ: "movie" }], stand: "x" }),
  machineId: async () => "srv",
  sammlungenVon: async () => ({ ok: true, data: ["Batman", "1080p Movies", "TECHNIK", "Technik 2"].map(roh), stand: "x" }),
}));

const session: Session = { plexId: 7, name: "Test", libs: [1], filter: KEIN_FILTER, admin: false };

describe("sammlungen.ausblenden", () => {
  it("fehlt in der Liste: exakter Titel, Schreibweise egal, Teiltreffer bleiben", async () => {
    vi.stubEnv("FOYER_DATA", "");
    const { sammlungen } = await import("./daten");
    const q = await sammlungen(session, 1);
    expect(q.data?.map((c) => c.titel).sort()).toEqual(["Batman", "Technik 2"]);
  });

  it("Bild-Proxy: Poster einer ausgeblendeten Sammlung gibt es nicht, auch ohne Inhaltsfilter", async () => {
    const { metaVerborgen } = await import("./sichtbarkeit");
    const m = (titel: string): Meta => ({ bibliothek: 1, typ: "collection", titelKey: "7", anzahl: 4, titel, jahr: null, summary: null, thumb: null, art: null, bewertungen: [] });
    expect(await metaVerborgen(m("1080p Movies"), KEIN_FILTER)).toBe(true);
    expect(await metaVerborgen(m("Batman"), KEIN_FILTER)).toBe(false);
    expect(await metaVerborgen({ ...m("1080p Movies"), typ: "movie" }, KEIN_FILTER)).toBe(false);
  });
});
