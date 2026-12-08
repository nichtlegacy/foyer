import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { bibliothekVon, liesWuensche, zuordnung } = await import("./seerr");

const r = (o: object, media: object = {}) => ({
  id: 1, type: "movie", status: 2, is4k: false, rootFolder: null, createdAt: "2026-11-06T22:20:02.000Z",
  requestedBy: { displayName: "Fremde Person", email: "a@b.de", plexUsername: "fremd" },
  ...o,
  media: { tmdbId: 10, status: 3, ratingKey: null, ...media },
});

describe("Seerr: Wünsche", () => {
  it("ohne Person, ohne 4K, ohne abgelehnte und gescheiterte, Zielordner ohne Schrägstrich am Ende", () => {
    const w = liesWuensche({
      results: [
        r({ id: 1 }),
        r({ id: 2, type: "tv", rootFolder: "/data/Serien-Doku/" }, { tmdbId: 11, status: 5, ratingKey: "99" }),
        r({ id: 3, is4k: true }),
        r({ id: 4, status: 3 }),
        r({ id: 5, status: 4 }),
        r({ id: 6, rootFolder: "/data/Unbekannt" }, { status: 4 }),
        r({ id: 7 }, { status: 1 }),
      ],
    });
    expect(w).toEqual([
      { id: 1, art: "movie", tmdbId: 10, stand: "arbeit", ordner: null, ratingKey: null, am: "2026-11-06T22:20:02.000Z" },
      { id: 2, art: "tv", tmdbId: 11, stand: "verfuegbar", ordner: "/data/Serien-Doku", ratingKey: 99, am: "2026-11-06T22:20:02.000Z" },
      { id: 6, art: "movie", tmdbId: 10, stand: "teilweise", ordner: "/data/Unbekannt", ratingKey: null, am: "2026-11-06T22:20:02.000Z" },
    ]);
    expect(JSON.stringify(w)).not.toMatch(/Fremde|@|fremd/);
  });
});

describe("Seerr: Zuordnung zu Plex-Bibliotheken (foyer.yaml)", () => {
  const plex = [{ id: 1, name: "Filme" }, { id: 2, name: "Serien" }, { id: 14, name: "Doku-Serien" }];
  const yaml = { ordner: { "/data/Filme": "Filme", "/data/Serien/": "Serien", "/data/Doku-Serien": "Doku-Serien" }, standard: { filme: "Filme", serien: "Serien" } };
  const w = (art: "movie" | "tv", ordner: string | null) => ({ art, ordner });

  it("Ordner → Bibliothek über den Plex-Titel, ohne Ordner der Standard der Art", () => {
    const z = zuordnung(yaml, plex);
    expect(z.unbekannt).toBe(0);
    expect(bibliothekVon(w("movie", "/data/Filme"), z)).toBe(1);
    expect(bibliothekVon(w("tv", "/data/Serien"), z)).toBe(2);
    expect(bibliothekVon(w("tv", "/data/Doku-Serien"), z)).toBe(14);
    expect(bibliothekVon(w("movie", null), z)).toBe(1);
    expect(bibliothekVon(w("tv", null), z)).toBe(2);
  });

  it("unbekannter Ordner: nicht gezeigt, kein Ersatz über feste IDs (auch nicht die alten Ordner)", () => {
    const z = zuordnung(yaml, plex);
    for (const ordner of ["/data/Unbekannt", "/data/Dokumentationen", "/data/Dokumentationen - Serien", "/"]) expect(bibliothekVon(w("movie", ordner), z)).toBeNull();
  });

  it("ohne foyer.yaml: nie eine Bibliothek, auch ohne Ordner nicht (kein Ersatz Filme 1, Serien 2)", () => {
    const z = zuordnung({ ordner: {}, standard: {} }, plex);
    for (const x of [w("movie", null), w("tv", null), w("movie", "/data/Filme"), w("tv", "/data/Serien")]) expect(bibliothekVon(x, z)).toBeNull();
  });

  it("Standard nur für die Art, für die er steht", () => {
    const z = zuordnung({ ordner: {}, standard: { filme: "Filme" } }, plex);
    expect(bibliothekVon(w("movie", null), z)).toBe(1);
    expect(bibliothekVon(w("tv", null), z)).toBeNull();
  });

  it("Einträge ohne passende Plex-Bibliothek werden ignoriert und gezählt", () => {
    const z = zuordnung({ ordner: { "/data/Filme": "Filme", "/data/X": "Gibt es nicht" }, standard: { serien: "Auch nicht" } }, plex);
    expect(z.unbekannt).toBe(2);
    expect(bibliothekVon(w("movie", "/data/Filme"), z)).toBe(1);
    expect(bibliothekVon(w("movie", "/data/X"), z)).toBeNull();
    expect(bibliothekVon(w("tv", null), z)).toBeNull();
  });
});
