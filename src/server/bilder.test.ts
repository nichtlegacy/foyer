import { mkdtemp, readdir, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { bildAntwort, raeumeAuf, type BildAnfrage, type BildDeps } from "./bilder-kern";
import { KEIN_FILTER, parseFilter } from "@/lib/inhaltsfilter";
import type { Meta } from "./plex";

const film: Meta = { bibliothek: 1, typ: "movie", titelKey: "10", anzahl: null, titel: "Film", jahr: 2020, summary: null, thumb: "/library/metadata/10/thumb/111", art: "/library/metadata/10/art/111", bewertungen: [] };
const png = () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });

let dir: string;
let deps: BildDeps;
let hole: Mock<BildDeps["hole"]>;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "foyer-bild-"));
  hole = vi.fn<BildDeps["hole"]>(async () => png());
  deps = { meta: async (k) => (k === "10" ? film : null), verborgen: async () => false, hole, cacheDir: dir, cacheMaxBytes: 1024 * 1024 };
});

const anfrage = (o: Partial<BildAnfrage> = {}): BildAnfrage => ({ ratingKey: "10", art: "poster", w: "300", libs: [1, 2], filter: KEIN_FILTER, ...o });

describe("Bild-Proxy", () => {
  it("liefert Bilder aus einer Bibliothek der Sitzung, mit Sicherheitsheadern", async () => {
    const r = await bildAntwort(anfrage(), deps);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toBe("private, no-cache");
    expect(r.headers.get("etag")).toMatch(/^"[0-9a-f]{32}"$/);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(hole).toHaveBeenCalledWith("/library/metadata/10/thumb/111", 300, 450);
  });

  /** Wie `laeuftGerade` (live.ts): Titel 10 läuft; `frei` sind die Bibliotheken, für die die Live-Freigabe gilt (`null` = alle) */
  const laeuftMit = (frei: number[] | null) => async (k: string) => k === "10" && { frei: frei && new Set(frei) };

  it("laufender Titel (nur mit live.alleStreams verdrahtet, live.ts): Bild auch aus fremder Bibliothek und trotz Inhaltsfilter, aber nur angemeldet", async () => {
    const laeuft = laeuftMit(null);
    const verborgen = async () => true;
    expect((await bildAntwort(anfrage({ libs: [2, 3] }), { ...deps, laeuft, verborgen })).status).toBe(200);
    expect((await bildAntwort(anfrage({ libs: [2, 3] }), { ...deps, laeuft: async () => false })).status).toBe(404);
    expect((await bildAntwort(anfrage({ libs: [2, 3] }), { ...deps, laeuft: async () => { throw new Error("Tautulli weg"); } })).status).toBe(404);
  });

  it("regulär freigegebenes Bild fragt die Live-Freigabe gar nicht (wartet nie auf Tautulli); erst wenn die normale Prüfung nicht reicht", async () => {
    const laeuft = vi.fn(laeuftMit(null));
    // Der Film liegt in Bibliothek 1 und die ist freigegeben
    expect((await bildAntwort(anfrage({ libs: [1] }), { ...deps, laeuft })).status).toBe(200);
    expect(laeuft).not.toHaveBeenCalled();
    // nicht freigegeben, vom Filter verborgen oder Filter nicht auswertbar: jetzt entscheidet die Live-Freigabe
    expect((await bildAntwort(anfrage({ libs: [2] }), { ...deps, laeuft })).status).toBe(200);
    expect((await bildAntwort(anfrage({ libs: [1] }), { ...deps, laeuft, verborgen: async () => true })).status).toBe(200);
    expect((await bildAntwort(anfrage({ libs: [1] }), { ...deps, laeuft, verborgen: async () => { throw new Error("Plex weg"); } })).status).toBe(200);
    expect(laeuft).toHaveBeenCalledTimes(3);
    // ohne Live-Freigabe bleibt es bei 404 bzw. 502
    const nein = async () => false as const;
    expect((await bildAntwort(anfrage({ libs: [1] }), { ...deps, laeuft: nein, verborgen: async () => true })).status).toBe(404);
    expect((await bildAntwort(anfrage({ libs: [1] }), { ...deps, laeuft: nein, verborgen: async () => { throw new Error("Plex weg"); } })).status).toBe(502);
  });

  it("laufender Titel aus einer ausgeblendeten Bibliothek: kein Bild, auch wenn die Live-Freigabe ihn meldet (Tautulli ohne oder mit veralteter Bibliothek)", async () => {
    // Der Film liegt laut Plex in Bibliothek 1; die ist ausgeblendet, frei sind nur 2 und 3
    expect((await bildAntwort(anfrage({ libs: [2, 3] }), { ...deps, laeuft: laeuftMit([2, 3]) })).status).toBe(404);
    expect((await bildAntwort(anfrage({ libs: [2, 3], ifNoneMatch: '"egal"' }), { ...deps, laeuft: laeuftMit([2, 3]) })).status).toBe(404);
    expect((await bildAntwort(anfrage({ libs: [2, 3] }), { ...deps, laeuft: laeuftMit([1, 2, 3]) })).status).toBe(200);
  });

  it("laufender Titel aus einer Bibliothek, die Foyer nicht kennt (in Plex neu angelegt): kein Bild, sobald etwas ausgeblendet ist; ohne Ausblendung bleibt die Live-Freigabe", async () => {
    // Der Film liegt laut Plex in Bibliothek 1; bekannt und frei sind nur 2 und 3 (die ausgeblendete könnte unter neuer ID die 1 sein)
    expect((await bildAntwort(anfrage({ libs: [] }), { ...deps, laeuft: laeuftMit([2, 3]) })).status).toBe(404);
    expect((await bildAntwort(anfrage({ libs: [] }), { ...deps, laeuft: laeuftMit([]) })).status).toBe(404);
    expect((await bildAntwort(anfrage({ libs: [] }), { ...deps, laeuft: laeuftMit(null) })).status).toBe(200);
  });

  it("fremde Bibliothek → 404, ohne bei Plex nachzufragen", async () => {
    const r = await bildAntwort(anfrage({ libs: [2, 3] }), deps);
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(hole).not.toHaveBeenCalled();
  });

  it("Freigabe ohne Bibliotheken: 404, Plex wird nicht gefragt", async () => {
    const meta = vi.fn(deps.meta);
    expect((await bildAntwort(anfrage({ libs: [] }), { ...deps, meta })).status).toBe(404);
    expect(meta).not.toHaveBeenCalled();
    expect(hole).not.toHaveBeenCalled();
  });

  it("ein im Browser gespeichertes Bild (ETag) gibt es nach einem Kontowechsel ohne Freigabe nicht als 304", async () => {
    const etag = (await bildAntwort(anfrage(), deps)).headers.get("etag")!;
    expect((await bildAntwort(anfrage({ ifNoneMatch: etag }), deps)).status).toBe(304);
    expect((await bildAntwort(anfrage({ libs: [2], ifNoneMatch: etag }), deps)).status).toBe(404);
  });

  it("unbekannte ID → 404", async () => {
    expect((await bildAntwort(anfrage({ ratingKey: "99" }), deps)).status).toBe(404);
    expect((await bildAntwort(anfrage({ ratingKey: "../etc" }), deps)).status).toBe(404);
    expect((await bildAntwort(anfrage({ ratingKey: "10abc" }), deps)).status).toBe(404);
  });

  it("nicht erlaubte Breite oder Art → 404", async () => {
    for (const w of ["299", "0", "-300", "300.0", "abc", "99999", "300 "]) expect((await bildAntwort(anfrage({ w }), deps)).status).toBe(404);
    expect((await bildAntwort(anfrage({ art: "thumb" }), deps)).status).toBe(404);
    expect(hole).not.toHaveBeenCalled();
  });

  it("alle erlaubten Breiten gehen, ohne Angabe gilt 300", async () => {
    for (const w of ["150", "300", "600", "1280", "1920", null]) expect((await bildAntwort(anfrage({ w }), deps)).status).toBe(200);
  });

  it("Backdrop nur mit Bibliotheksfreigabe und erneuter Cache-Prüfung", async () => {
    const r = await bildAntwort(anfrage({ art: "art", w: "1280" }), deps);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-cache");
    expect((await bildAntwort(anfrage({ art: "art", w: "1280", libs: [2], ifNoneMatch: r.headers.get("etag") }), deps)).status).toBe(404);
  });

  it("lehnt Nicht-Bilder, zu große Bilder und Fehler der Quelle ab", async () => {
    hole.mockResolvedValueOnce(new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect((await bildAntwort(anfrage({ w: "150" }), deps)).status).toBe(502);
    hole.mockResolvedValueOnce(new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }));
    expect((await bildAntwort(anfrage({ w: "600" }), deps)).status).toBe(502);
    hole.mockResolvedValueOnce(new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers: { "content-type": "image/jpeg" } }));
    expect((await bildAntwort(anfrage({ w: "1280" }), deps)).status).toBe(502);
    hole.mockRejectedValueOnce(new Error("Timeout"));
    expect((await bildAntwort(anfrage({ w: "1920" }), deps)).status).toBe(502);
  });

  it("Datei-Cache: zweiter Abruf kommt aus dem Volume, neuer Plex-Pfad ergibt neuen Eintrag", async () => {
    await bildAntwort(anfrage(), deps);
    await bildAntwort(anfrage(), deps);
    expect(hole).toHaveBeenCalledTimes(1);
    expect(await readdir(dir)).toHaveLength(1);
    deps.meta = async () => ({ ...film, thumb: "/library/metadata/10/thumb/222" });
    await bildAntwort(anfrage(), deps);
    expect(hole).toHaveBeenCalledTimes(2);
    expect(await readdir(dir)).toHaveLength(2);
  });

  it("legt ein neues Cache-Verzeichnis nur für den Besitzer an", async () => {
    const cacheDir = join(dir, "cache");
    expect((await bildAntwort(anfrage(), { ...deps, cacheDir })).status).toBe(200);
    expect((await stat(cacheDir)).mode & 0o777).toBe(0o700);
  });

  it("gleichzeitige Anfragen teilen sich einen Abruf bei Plex", async () => {
    await Promise.all([bildAntwort(anfrage({ w: "600" }), deps), bildAntwort(anfrage({ w: "600" }), deps)]);
    expect(hole).toHaveBeenCalledTimes(1);
  });

  it("Plex nicht erreichbar → 502", async () => {
    deps.meta = async () => {
      throw new Error("x");
    };
    expect((await bildAntwort(anfrage(), deps)).status).toBe(502);
  });

  it("ETag: passender If-None-Match gibt 304, aber erst nach der Berechtigungsprüfung", async () => {
    const etag = (await bildAntwort(anfrage(), deps)).headers.get("etag")!;
    const r = await bildAntwort(anfrage({ ifNoneMatch: `W/${etag}` }), deps);
    expect(r.status).toBe(304);
    expect(r.headers.get("cache-control")).toBe("private, no-cache");
    expect((await bildAntwort(anfrage({ ifNoneMatch: etag, libs: [2] }), deps)).status).toBe(404);
  });
});

describe("Sammlungen (Collections)", () => {
  // Plex liefert Sammlungen wie Titel unter /library/metadata/<id>, mit der Bibliothek aus dem Container (siehe parseMeta)
  const sammlung: Meta = { bibliothek: 5, typ: "collection", titelKey: "77", anzahl: 12, titel: "Marvel Cinematic Universe", jahr: null, summary: null, thumb: "/library/metadata/77/thumb/333", art: null, bewertungen: [] };
  beforeEach(() => {
    deps.meta = async (k) => (k === "77" ? sammlung : null);
  });

  it("Poster nur, wenn die Sammlung in einer freigegebenen Bibliothek liegt", async () => {
    expect((await bildAntwort(anfrage({ ratingKey: "77", libs: [1, 5] }), deps)).status).toBe(200);
    expect(hole).toHaveBeenCalledWith("/library/metadata/77/thumb/333", 300, 450);
    hole.mockClear();
    expect((await bildAntwort(anfrage({ ratingKey: "77", libs: [1, 2] }), deps)).status).toBe(404);
    expect(hole).not.toHaveBeenCalled();
  });

  it("304 nur nach bestandener Prüfung", async () => {
    const etag = (await bildAntwort(anfrage({ ratingKey: "77", libs: [5] }), deps)).headers.get("etag")!;
    expect((await bildAntwort(anfrage({ ratingKey: "77", libs: [2], ifNoneMatch: etag }), deps)).status).toBe(404);
  });
});

describe("Inhaltsfilter der Freigabe", () => {
  const filter = parseFilter("label!=4K");
  const mitFilter = { ...KEIN_FILTER, movie: filter };
  it("verborgener Titel → 404, ohne bei Plex nach dem Bild zu fragen", async () => {
    deps.verborgen = async (m) => m.titelKey === "10";
    expect((await bildAntwort(anfrage({ filter: mitFilter }), deps)).status).toBe(404);
    expect(hole).not.toHaveBeenCalled();
  });
  it("die Prüfung bekommt den Filter der Sitzung, nicht verborgene Titel liefern das Bild", async () => {
    const verborgen = vi.fn(async () => false);
    deps.verborgen = verborgen;
    expect((await bildAntwort(anfrage({ filter: mitFilter }), deps)).status).toBe(200);
    expect(verborgen).toHaveBeenCalledWith(film, mitFilter);
  });
  it("ein verborgener Titel bekommt auch kein 304 auf den ETag, den der Browser aus früherer Zeit hat", async () => {
    const etag = (await bildAntwort(anfrage(), deps)).headers.get("etag")!;
    deps.verborgen = async () => true;
    expect((await bildAntwort(anfrage({ filter: mitFilter, ifNoneMatch: etag }), deps)).status).toBe(404);
  });
  it("nicht feststellbar (Plex-Fehler): 502, nie das Bild", async () => {
    deps.verborgen = async () => {
      throw new Error("Plex nicht erreichbar");
    };
    expect((await bildAntwort(anfrage({ filter: mitFilter }), deps)).status).toBe(502);
    expect(hole).not.toHaveBeenCalled();
  });
});

describe("Datei-Cache aufräumen", () => {
  it("löscht über dem Budget die ältesten Dateien bis unter 80 %", async () => {
    for (let i = 0; i < 10; i++) {
      const f = join(dir, `${i}.jpg`);
      await writeFile(f, new Uint8Array(100));
      await utimes(f, 1000 + i, 1000 + i);
    }
    await raeumeAuf(dir, 1000);
    expect((await readdir(dir)).sort()).toEqual(["0.jpg", "1.jpg", "2.jpg", "3.jpg", "4.jpg", "5.jpg", "6.jpg", "7.jpg", "8.jpg", "9.jpg"]);
    await raeumeAuf(dir, 900);
    expect((await readdir(dir)).sort()).toEqual(["3.jpg", "4.jpg", "5.jpg", "6.jpg", "7.jpg", "8.jpg", "9.jpg"]);
  });
});
