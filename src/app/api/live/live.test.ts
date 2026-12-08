import { beforeEach, expect, test, vi } from "vitest";

/**
 * /api/live bei ausgeschalteter Anzeige (`live.anzeigen: false`): angemeldet eine leere Antwort, ohne Tautulli oder Plex zu fragen;
 * ohne Sitzung weiterhin 401. Sitzung, Einstellung und Quellen gemockt, die Route und `live()` echt.
 */
let angemeldet = true;
let anzeigen = false;
const abrufe = vi.fn();
vi.mock("@/server/session", () => ({ getSession: async () => (angemeldet ? { plexId: 7, name: "Ich", thumb: "", libs: [1], admin: false } : null) }));
vi.mock("@/server/instanz", () => ({ instanz: () => ({ live: { anzeigen, alleStreams: true }, bibliotheken: [] }) }));
vi.mock("@/server/verwaltung-server", () => ({ aktiveStreams: async () => (abrufe(), { streams: [] }) }));
vi.mock("@/server/bibliotheken", () => ({ bibliothekenInfo: async () => (abrufe(), []) }));
vi.mock("@/server/sichtbarkeit", () => ({ sichtVon: async () => (abrufe(), {}) }));

const { GET } = await import("./route");
const { liveNachAntwort } = await import("@/lib/live");

beforeEach(() => {
  angemeldet = true;
  anzeigen = false;
  abrufe.mockClear();
});

test("Anzeige aus: keine Streams, kein Abruf der Quellen, nicht cachebar", async () => {
  const res = await GET();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toContain("no-store");
  const body = await res.json();
  expect(body).toBeNull();
  // der offene Tab leert die Karte mit dieser Antwort
  expect(liveNachAntwort(body, 5)).toEqual({ streams: [], stand: 5 });
  expect(abrufe).not.toHaveBeenCalled();
});

test("Anzeige aus, ohne Sitzung: weiter 401", async () => {
  angemeldet = false;
  expect((await GET()).status).toBe(401);
  expect(abrufe).not.toHaveBeenCalled();
});

test("Anzeige an: die Quellen werden gefragt (Gegenprobe)", async () => {
  anzeigen = true;
  const res = await GET();
  expect(await res.json()).toMatchObject({ streams: [] });
  expect(abrufe).toHaveBeenCalled();
});
