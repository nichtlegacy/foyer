import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Sektion } from "@/lib/bibliotheken";
import { KEIN_FILTER, parseFilter } from "@/lib/inhaltsfilter";
import type { Session } from "./session";

/**
 * Seerr und Uptime Kuma sind optional: jede Kombination aus Umgebung und foyer.yaml ergibt die richtigen Dienste, und die
 * Datenfunktionen rufen ohne den Dienst nichts ab und liefern keinen Fehler (leere Liste statt Fehlerseite).
 * Plex, Seerr und Kuma sind gemockt, die Auswahl und Filterung sind die echten.
 */
const stand = "2026-12-07T00:00:00.000Z";
const SEKTIONEN: Sektion[] = [{ id: 1, name: "Filme", typ: "movie" }, { id: 2, name: "Serien", typ: "show" }, { id: 3, name: "Clips", typ: "movie" }, { id: 4, name: "Privat", typ: "movie" }];
/** Weicht der frische Stand aus Plex (höchstens 30 s alt) vom üblichen (bis 1 h alt) ab? */
let frischeSektionen: Sektion[] | null = null;
vi.mock("./plex", () => ({
  sektionen: async () => ({ ok: true, data: SEKTIONEN, stand }),
  sektionenFrisch: async () => ({ ok: true, data: frischeSektionen ?? SEKTIONEN, stand }),
  titelMitLabel: async () => ({ ok: true, data: { "10": [] }, stand }),
  meta: async (key: string) => ({
    bibliothek: key === "30" ? 3 : key === "40" ? 4 : 1, titelKey: key, typ: "movie", thumb: `/library/metadata/${key}/thumb/1`,
  }),
}));

const getSession = vi.fn<() => Promise<Session | null>>();
vi.mock("./session", () => ({ getSession }));

const wunschAbruf = vi.fn();
vi.mock("./seerr", async (orig) => ({ ...(await orig<typeof import("./seerr")>()), letzteWuensche: () => wunschAbruf() }));

const BASIS = {
  PLEX_URL: "http://plex.test", PLEX_TOKEN: "t", TAUTULLI_URL: "http://tautulli.test", TAUTULLI_KEY: "k",
  FOYER_SESSION_SECRET: "x".repeat(32), FOYER_PUBLIC_URL: "https://guide.example",
};
const SEERR = { SEERR_URL: "http://seerr.test", SEERR_KEY: "geheim" };
const KUMA = { KUMA_URL: "http://kuma.test", KUMA_SLUG: "status" };

const YAML = `
seerr:
  url: https://wuensche.example.com
  ordner:
    /data/Filme: Filme
    /data/Serien: Serien
    /data/Clips: Clips
    /data/Weg: Gibt es nicht
  standard:
    filme: Filme
kuma:
  statusseite: https://status.example.com
  dienste:
    - { id: 1, name: Plex, beschreibung: Filme und Serien, url: "https://app.plex.tv", zeichen: plex }
    - { id: 2, name: Wünsche, url: "https://wuensche.example.com" }
    - { id: 3, name: Ohne Messung }
bibliotheken:
  - { name: Clips, ausblenden: true }
`;

const session = (libs: number[]): Session => ({ plexId: 7, name: "Ich", libs, filter: KEIN_FILTER, admin: false });

async function lade(env: Record<string, string>, yaml = YAML) {
  vi.resetModules();
  // Der Zwischenspeicher liegt auf globalThis (cache.ts) und überlebt resetModules
  (globalThis as { __foyerCache?: { clear(): void } }).__foyerCache?.clear();
  for (const k of ["SEERR_URL", "SEERR_KEY", "KUMA_URL", "KUMA_SLUG"]) vi.stubEnv(k, "");
  for (const [k, v] of Object.entries({ ...BASIS, FOYER_DATA: "", ...env })) vi.stubEnv(k, v);
  const datei = join(mkdtempSync(join(tmpdir(), "foyer-dienste-")), "foyer.yaml");
  writeFileSync(datei, yaml);
  vi.stubEnv("FOYER_CONFIG", datei);
  vi.stubEnv("FOYER_CACHE_DIR", join(datei, "..", "bilder"));
  const [d, daten, links] = await Promise.all([import("./dienste"), import("./daten"), import("./links")]);
  return { dienste: d.dienste, daten, links };
}

beforeEach(() => {
  frischeSektionen = null;
  getSession.mockReset().mockResolvedValue(null);
  wunschAbruf.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Verfügbarkeit aus Umgebung und foyer.yaml", () => {
  it.each([
    ["Seerr und Kuma", { ...SEERR, ...KUMA }, { seerr: true, kuma: true }],
    ["nur Seerr", SEERR, { seerr: true, kuma: false }],
    ["nur Kuma", KUMA, { seerr: false, kuma: true }],
    ["weder noch", {}, { seerr: false, kuma: false }],
    ["Seerr nur zur Hälfte", { SEERR_URL: "http://seerr.test" }, { seerr: false, kuma: false }],
  ])("%s", async (_, env, erwartet) => {
    const { dienste } = await lade(env);
    expect(dienste()).toEqual(erwartet);
  });

  it("foyer.yaml allein schaltet nichts an: Links und Dienste nur mit der Umgebung", async () => {
    const { links } = await lade({});
    expect(links.seerrLink()).toBeUndefined();
    expect(links.statusLink()).toBeUndefined();
  });

  it("Links nur aus foyer.yaml, mit Startwarnung bei fehlenden Links", async () => {
    const mit = await lade({ ...SEERR, ...KUMA });
    expect(mit.links.seerrLink()).toBe("https://wuensche.example.com");
    expect(mit.links.statusLink()).toBe("https://status.example.com");
    const ohne = await lade({ ...SEERR, ...KUMA }, "kuma: { dienste: [ { id: 1, name: Plex } ] }");
    const warn = vi.mocked(console.warn);
    mit.links.warneFehlendeLinks();
    expect(warn).not.toHaveBeenCalled();
    ohne.links.warneFehlendeLinks();
    expect(ohne.links.seerrLink()).toBeUndefined();
    expect(ohne.links.statusLink()).toBeUndefined();
    expect(warn.mock.calls.flat()).toEqual([
      "[foyer.yaml] seerr.url is missing: Seerr is shown without a link",
      "[foyer.yaml] kuma.statusseite is missing: status is shown without a link",
    ]);
  });

  it("Kuma ohne Dienste in foyer.yaml: aus, einmal eine Warnung ohne Werte", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { dienste, links } = await lade(KUMA, "");
    expect(dienste().kuma).toBe(false);
    dienste();
    dienste();
    expect(links.statusLink()).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/kuma\.test|status"/);
  });

  it("Fixtures: beides an (die Testdaten bringen Status mit)", async () => {
    const { dienste } = await lade({ FOYER_DATA: "fixtures", NODE_ENV: "test" });
    expect(dienste()).toEqual({ seerr: true, kuma: true });
  });
});

describe("Wünsche (Startseite, Bild-Proxy) nach Seerr und Zielordner", () => {
  const w = (id: number, art: "movie" | "tv", ordner: string | null, ratingKey: number | null = null) => ({ id, art, tmdbId: id, stand: "wartet", ordner, ratingKey, am: "2026-12-01T10:00:00.000Z", titel: `Titel ${id}`, jahr: "2026", poster: null });
  const ALLE = [
    w(1, "movie", "/data/Filme"),
    w(2, "tv", "/data/Serien"),
    w(3, "movie", "/data/Unbekannt"), // Ordner nicht in foyer.yaml
    w(4, "movie", null), // Seerr-Standard, foyer.yaml kennt `standard.filme`
    w(5, "tv", null), // Standard für Serien fehlt in foyer.yaml
    w(6, "movie", "/data/Clips"), // Bibliothek ausgeblendet
    w(7, "movie", "/data/Weg"), // Plex-Bibliothek gibt es nicht
  ];

  it("ohne Seerr: keine Wünsche, kein Abruf, kein Fehler (alle Kombinationen mit und ohne Kuma)", async () => {
    for (const env of [{}, KUMA]) {
      const { daten } = await lade(env);
      expect(await daten.wuensche(session([1, 2]))).toMatchObject({ ok: true, data: [] });
    }
    expect(wunschAbruf).not.toHaveBeenCalled();
  });

  it("mit Seerr: nur Wünsche mit zugeordnetem Ordner (oder Standard) in einer eigenen, nicht ausgeblendeten Bibliothek", async () => {
    wunschAbruf.mockResolvedValue({ ok: true, data: ALLE, stand });
    for (const env of [SEERR, { ...SEERR, ...KUMA }]) {
      const { daten } = await lade(env);
      const q = await daten.wuensche(session([1, 2, 3]));
      expect(q.ok).toBe(true);
      expect(q.data!.map((x) => x.titel)).toEqual(["Titel 1", "Titel 2", "Titel 4"]);
      expect(q.data![0].href).toBe("https://wuensche.example.com/movie/1");
    }
  });

  it("Wünsche bleiben auch ohne seerr.url sichtbar und haben keinen Link", async () => {
    wunschAbruf.mockResolvedValue({ ok: true, stand, data: [ALLE[0]] });
    const { daten } = await lade(SEERR, "seerr: { ordner: { /data/Filme: Filme } }");
    const q = await daten.wuensche(session([1]));
    expect(q.data?.map((x) => [x.titel, x.href])).toEqual([["Titel 1", undefined]]);
  });

  it("in eine ausgeblendete oder nicht freigegebene Bibliothek verschobene Titel fehlen trotz passendem Seerr-Ordner", async () => {
    wunschAbruf.mockResolvedValue({ ok: true, stand, data: [
      w(1, "movie", "/data/Filme", 11), w(2, "movie", "/data/Filme", 30), w(3, "movie", "/data/Filme", 40),
    ] });
    const { daten } = await lade(SEERR);
    expect((await daten.wuensche(session([1, 3]))).data?.map((x) => x.titel)).toEqual(["Titel 1"]);
  });

  it("nur aus Bibliotheken der Person", async () => {
    wunschAbruf.mockResolvedValue({ ok: true, data: ALLE, stand });
    const { daten } = await lade(SEERR);
    expect((await daten.wuensche(session([1]))).data!.map((x) => x.titel)).toEqual(["Titel 1", "Titel 4"]);
    expect((await daten.wuensche(session([2]))).data!.map((x) => x.titel)).toEqual(["Titel 2"]);
    expect((await daten.wuensche(session([]))).data).toEqual([]);
  });

  it("Inhaltsfilter gilt für Wünsche und ihre Poster, auch bei verfügbaren Titeln ohne ratingKey", async () => {
    const ungeprueft = "Ungeprueft01.jpg";
    const offen = "Sichtbar123.jpg";
    wunschAbruf.mockResolvedValue({ ok: true, stand, data: [
      { ...w(1, "movie", "/data/Filme"), stand: "verfuegbar", poster: ungeprueft },
      w(2, "movie", "/data/Filme", 10),
      { ...w(3, "movie", "/data/Filme", 11), poster: offen },
    ] });
    const { daten } = await lade(SEERR);
    const { wunschbildFuerAnfrage } = await import("./bilder");
    const bildAbruf = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }));
    vi.stubGlobal("fetch", bildAbruf);
    const poster = (datei: string, headers?: HeadersInit) => wunschbildFuerAnfrage(new Request(`https://foyer.test/wunschbild/${datei}`, { headers }), datei);
    const ohneFilter = session([1]);
    getSession.mockResolvedValue(ohneFilter);
    expect((await daten.wuensche(ohneFilter)).data?.map((x) => x.titel)).toEqual(["Titel 1", "Titel 2", "Titel 3"]);
    const vorher = await poster(ungeprueft);
    expect(vorher.status).toBe(200);
    const etag = vorher.headers.get("etag")!;
    const mitFilter = { ...ohneFilter, filter: { ...KEIN_FILTER, movie: parseFilter("label!=4K") } };
    getSession.mockResolvedValue(mitFilter);
    expect((await daten.wuensche(mitFilter)).data?.map((x) => x.titel)).toEqual(["Titel 3"]);
    expect((await poster(ungeprueft, { "if-none-match": etag })).status).toBe(404);
    expect((await poster(offen)).status).toBe(200);
    expect(bildAbruf).toHaveBeenCalledTimes(2);
  });

  it("ein unbekannter Zielordner verdrängt keine zugeordnete Anfrage desselben Titels", async () => {
    const { daten } = await lade(SEERR);
    const { letzteWuensche } = await vi.importActual<typeof import("./seerr")>("./seerr");
    wunschAbruf.mockImplementation(letzteWuensche);
    const anfrage = (id: number, rootFolder: string) => ({
      id, rootFolder, type: "movie", status: 2, createdAt: stand, media: { tmdbId: 10, status: 2 },
    });
    const abruf = vi.fn(async (url: URL) => new URL(url).pathname === "/api/v1/request"
      ? Response.json({ results: [anfrage(1, "/data/Unbekannt"), anfrage(2, "/data/Filme"), anfrage(3, "/data/Filme")] })
      : Response.json({ title: "Testfilm" }));
    vi.stubGlobal("fetch", abruf);
    expect((await daten.wuensche(session([1]))).data?.map((x) => x.titel)).toEqual(["Testfilm"]);
    expect(abruf).toHaveBeenCalledTimes(2);
  });

  it("ohne foyer.yaml: kein Wunsch, kein Ersatz über feste IDs (früher Filme 1, Serien 2)", async () => {
    wunschAbruf.mockResolvedValue({ ok: true, data: ALLE, stand });
    const { daten } = await lade(SEERR, "");
    expect((await daten.wuensche(session([1, 2, 3, 4]))).data).toEqual([]);
  });

  it("ein Eintrag ohne passende Plex-Bibliothek wird einmal ohne Werte gemeldet", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    wunschAbruf.mockResolvedValue({ ok: true, data: ALLE, stand });
    const { daten } = await lade(SEERR);
    await daten.wuensche(session([1]));
    await daten.wuensche(session([1]));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/Weg|Gibt es nicht|\/data/);
  });

  it("Bild-Proxy für Wunschposter: ohne Seerr immer 404, ohne Abruf", async () => {
    await lade({});
    const { wunschbildFuerAnfrage } = await import("./bilder");
    const r = await wunschbildFuerAnfrage(new Request("http://x/wunschbild/kTOeFV92c3QHJ3bEkT660P7BcWN.jpg"), "kTOeFV92c3QHJ3bEkT660P7BcWN.jpg");
    expect(r.status).toBe(404);
    expect(wunschAbruf).not.toHaveBeenCalled();
  });

  it("Bild-Proxys bleiben ausgeloggt gesperrt, auch mit live.alleStreams und Seerr", async () => {
    await lade(SEERR, "live: { alleStreams: true }");
    const { bildFuerAnfrage, wunschbildFuerAnfrage } = await import("./bilder");
    const abruf = vi.fn();
    vi.stubGlobal("fetch", abruf);
    for (const art of ["poster", "art"]) {
      expect((await bildFuerAnfrage(new Request(`https://foyer.test/img/10/${art}`), "10", art)).status).toBe(404);
    }
    expect((await wunschbildFuerAnfrage(new Request("https://foyer.test/wunschbild/Testposter01.jpg"), "Testposter01.jpg")).status).toBe(404);
    expect(abruf).not.toHaveBeenCalled();
    expect(wunschAbruf).not.toHaveBeenCalled();
  });
});

describe("Plex-Bilder", () => {
  it("ausgeblendete Bibliothek liefert trotz Freigabe und bekanntem ETag 404", async () => {
    await lade({}, "");
    getSession.mockResolvedValue(session([1, 3]));
    const { bildFuerAnfrage } = await import("./bilder");
    const { _resetInstanz } = await import("./instanz");
    const abruf = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }));
    vi.stubGlobal("fetch", abruf);
    const url = "https://foyer.test/img/30/poster";
    const offen = await bildFuerAnfrage(new Request(url), "30", "poster");
    expect(offen.status).toBe(200);
    writeFileSync(process.env.FOYER_CONFIG!, YAML);
    _resetInstanz();
    const verborgen = await bildFuerAnfrage(new Request(url, { headers: { "if-none-match": offen.headers.get("etag")! } }), "30", "poster");
    expect(verborgen.status).toBe(404);
    expect(verborgen.headers.get("cache-control")).toBe("no-store");
    expect(abruf).toHaveBeenCalledTimes(1);
  });

  it("live.alleStreams mit Ausblendung: auch das reguläre Bild verlangt den frischen Stand der Bibliotheken (in Plex auf einen ausgeblendeten Namen umbenannt), kein 304 aus dem alten", async () => {
    await lade({}, "bibliotheken:\n  - { name: Privat, ausblenden: true }\nlive: { alleStreams: true }");
    getSession.mockResolvedValue(session([1]));
    const { bildFuerAnfrage } = await import("./bilder");
    // Tautulli: nichts läuft; alles andere ist das Bild aus Plex
    vi.stubGlobal("fetch", async (u: URL | string) =>
      String(u).startsWith("http://tautulli.test") ? Response.json({ response: { result: "success", data: { sessions: [] } } }) : new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }));
    const url = "https://foyer.test/img/10/poster";
    const offen = await bildFuerAnfrage(new Request(url), "10", "poster");
    expect(offen.status).toBe(200);
    // Bibliothek 1 heißt in Plex jetzt „Privat“ (ausgeblendet); der übliche Stand führt sie noch als „Filme“
    frischeSektionen = SEKTIONEN.map((x) => (x.id === 1 ? { ...x, name: "Privat" } : x.id === 4 ? { ...x, name: "Früher privat" } : x));
    expect((await bildFuerAnfrage(new Request(url), "10", "poster")).status).toBe(404);
    expect((await bildFuerAnfrage(new Request(url, { headers: { "if-none-match": offen.headers.get("etag")! } }), "10", "poster")).status).toBe(404);
    // ohne alleStreams bleibt es beim üblichen Stand (dort sieht nur etwas, wer die Freigabe in Plex hat)
    writeFileSync(process.env.FOYER_CONFIG!, "bibliotheken:\n  - { name: Privat, ausblenden: true }");
    (await import("./instanz"))._resetInstanz();
    expect((await bildFuerAnfrage(new Request(url), "10", "poster")).status).toBe(200);
  });

  it("laufende Streams in der Verwaltung bekommen Poster aus ausgeblendeten Bibliotheken nie, auch nicht mit Live-Freigabe (ausblenden schlägt live.alleStreams)", async () => {
    await lade({});
    getSession.mockResolvedValue({ ...session([1, 3]), admin: true });
    const { laufendeStreams } = await import("./verwaltung-server");
    const { _resetInstanz } = await import("./instanz");
    vi.stubGlobal("fetch", async () => Response.json({
      response: { result: "success", data: { sessions: [
        { title: "Sichtbar", media_type: "movie", rating_key: 10, section_id: 1 },
        { title: "Ausgeblendet", media_type: "movie", rating_key: 30, section_id: 3 },
      ] } },
    }));
    expect((await laufendeStreams())?.streams.map((s) => s.poster)).toEqual([10, null]);
    writeFileSync(process.env.FOYER_CONFIG!, `${YAML}\nlive: { alleStreams: true }`);
    _resetInstanz();
    expect((await laufendeStreams())?.streams.map((s) => s.poster)).toEqual([10, null]);
    // ohne jede Ausblendung gibt alleStreams alles frei: alle Poster bleiben
    writeFileSync(process.env.FOYER_CONFIG!, "live: { alleStreams: true }");
    _resetInstanz();
    expect((await laufendeStreams())?.streams.map((s) => s.poster)).toEqual([10, 30]);
  });

  it("Tautulli fällt aus: die Verwaltung behält den letzten Stand der Streams, die strenge Abfrage (Anzeige und Bildfreigabe) nach 30 s nicht mehr", async () => {
    await lade({});
    const { aktiveStreams } = await import("./verwaltung-server");
    let da = true;
    vi.stubGlobal("fetch", async () => (da ? Response.json({ response: { result: "success", data: { sessions: [{ title: "Läuft", media_type: "movie", rating_key: 10, section_id: 1 }] } } }) : new Response(null, { status: 502 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const t0 = Date.now();
    const uhr = vi.spyOn(Date, "now").mockReturnValue(t0);
    expect((await aktiveStreams(true))?.streams.map((x) => x.titel)).toEqual(["Läuft"]);
    da = false;
    // innerhalb der Haltezeit gilt der Stand noch
    uhr.mockReturnValue(t0 + 29_000);
    expect((await aktiveStreams(true))?.streams).toHaveLength(1);
    uhr.mockReturnValue(t0 + 31_000);
    expect(await aktiveStreams(true)).toBeNull();
    expect((await aktiveStreams())?.streams.map((x) => x.titel)).toEqual(["Läuft"]);
    // auch während der Wiederholsperre nach dem Fehler kommt streng nichts
    uhr.mockReturnValue(t0 + 40_000);
    expect(await aktiveStreams(true)).toBeNull();
    da = true;
    uhr.mockReturnValue(t0 + 70_000);
    expect((await aktiveStreams(true))?.streams).toHaveLength(1);
  });
});

describe("Status (Kuma) nach foyer.yaml", () => {
  const beat = (...status: number[]) => status.map((s) => ({ status: s }));
  /** Kuma: Heartbeats (Monitor 3 fehlt, Monitor 2 ist kaputt) und Badges (Monitor 3 antwortet mit 500) */
  const kuma = vi.fn(async (u: string | URL | Request) => {
    const url = new URL(typeof u === "string" ? u : u instanceof URL ? u : u.url);
    if (url.pathname.startsWith("/api/status-page/heartbeat/")) return Response.json({ heartbeatList: { "1": beat(1, 1), "2": "kaputt", "99": beat(0) } });
    const m = /^\/api\/badge\/(\d+)\/uptime\/(\d+)$/.exec(url.pathname);
    if (!m || m[1] === "3") return new Response("nein", { status: 500 });
    return new Response(`<svg><title>Uptime (${m[2]}h): 99.50%</title></svg>`);
  });

  beforeEach(() => {
    kuma.mockClear();
    vi.stubGlobal("fetch", kuma);
  });

  it("ohne Kuma (oder ohne Dienste): ok mit leerer Liste, es wird nichts abgerufen", async () => {
    for (const [env, yaml] of [[{}, YAML], [SEERR, YAML], [KUMA, ""]] as const) {
      const { daten } = await lade(env, yaml);
      expect(await daten.status()).toMatchObject({ ok: true, data: { dienste: [] } });
    }
    expect(kuma).not.toHaveBeenCalled();
  });

  it("mit Kuma: nur die Dienste aus foyer.yaml, in dieser Reihenfolge; ein Monitor ohne Messung ist nur selbst unbekannt", async () => {
    for (const env of [KUMA, { ...SEERR, ...KUMA }]) {
      const { daten } = await lade(env);
      const q = await daten.status();
      expect(q.ok).toBe(true);
      const d = q.data!.dienste;
      expect(d.map((x) => x.id)).toEqual(["1", "2", "3"]);
      expect(d.map((x) => x.aktuell)).toEqual(["up", "unbekannt", "unbekannt"]);
      expect(d[0]).toMatchObject({ name: "Plex", beschreibung: "Filme und Serien", url: "https://app.plex.tv", zeichen: "plex" });
      expect(d[0].fenster?.["24h"].bars).toHaveLength(24);
      expect(d[1].name).toBe("Wünsche");
      expect(d[1].zeichen).toBeUndefined();
      expect(d[1].fenster?.["30d"].pct).toBe(99.5);
      expect(d[2].fenster).toBeNull();
    }
    // abgefragt werden nur die Monitore aus foyer.yaml, nie feste IDs
    const ids = new Set(kuma.mock.calls.map(([u]) => /\/badge\/(\d+)\//.exec(String(u))?.[1]).filter(Boolean));
    expect(ids).toEqual(new Set(["1", "2", "3"]));
  });

  it("antwortet Kuma für keinen Monitor, scheitert der Abruf als Ganzes (Fehler statt lauter „unbekannt“)", async () => {
    vi.stubGlobal("fetch", async () => new Response("nein", { status: 500 }));
    const { daten } = await lade(KUMA);
    const q = await daten.status();
    expect(q.ok).toBe(false);
  });
});
