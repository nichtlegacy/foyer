import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * Anmeldung gegen ein gemocktes plex.tv (docs/security-design.md → Tests): Zuordnung Plex-Konto → Server-Zugang → Bibliotheken,
 * und dass ein Aussetzer von plex.tv beim Login weder „kein Zugang“ meldet noch die Freigaben aller anderen löscht.
 */
const TV = "http://plex-tv.test";
const ENV = {
  PLEX_URL: "http://plex.test:32400",
  PLEX_TOKEN: "ADMINTOKEN",
  PLEX_TV_URL: TV,
  PLEX_MACHINE_ID: "maschine",
  TAUTULLI_URL: "http://tautulli.test",
  TAUTULLI_KEY: "k",
  FOYER_SESSION_SECRET: "x".repeat(40),
  FOYER_PUBLIC_URL: "https://guide.test",
};
for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);

const { KEIN_FILTER } = await import("@/lib/inhaltsfilter");
const { _resetConfig } = await import("./config");
const { cache } = await import("./cache");
const { anmelden, bibliothekenVon, freigaben, pinAbfragen } = await import("./plex");

let shared = `<MediaContainer><SharedServer userID="4242" allLibraries="0"><Section key="1" shared="1"/><Section key="2" shared="1"/><Section key="5" shared="0"/></SharedServer></MediaContainer>`;
let sharedKaputt = false;
const ressourcen: Record<string, object[]> = {
  USERTOKEN: [{ clientIdentifier: "maschine", provides: "server" }],
  OWNERTOKEN: [{ clientIdentifier: "maschine", provides: "server" }],
  FREMDTOKEN: [{ clientIdentifier: "anderer-server", provides: "server" }],
};
const nutzer: Record<string, object> = { ADMINTOKEN: { id: 1, username: "owner" }, OWNERTOKEN: { id: 1, username: "owner" }, USERTOKEN: { id: 4242, title: "Anna" }, FREMDTOKEN: { id: 77, username: "fremd" } };
const gesehen: { url: string; token: string | null }[] = [];

const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
vi.stubGlobal("fetch", async (input: string | URL, init: RequestInit = {}) => {
  const url = String(input);
  const token = new Headers(init.headers).get("x-plex-token");
  gesehen.push({ url, token });
  if (url.startsWith(ENV.PLEX_URL) && url.includes("/library/sections")) return json({ MediaContainer: { Directory: [1, 2, 5, 16].map((k) => ({ key: k, title: `B${k}`, type: "movie" })) } });
  if (url === `${TV}/api/servers/maschine/shared_servers`) return sharedKaputt ? new Response("", { status: 503 }) : new Response(shared);
  if (url === `${TV}/api/v2/user`) return nutzer[token ?? ""] ? json(nutzer[token!]) : json({}, 401);
  if (url.startsWith(`${TV}/api/v2/resources`)) return json(ressourcen[token ?? ""] ?? []);
  if (url.startsWith(`${TV}/api/v2/pins/1?`)) return json({ id: 1, code: "c", authToken: null });
  if (url.startsWith(`${TV}/api/v2/pins/2?`)) return json({ id: 2, code: "c", authToken: "USERTOKEN" });
  if (url.startsWith(`${TV}/api/v2/pins/`)) return new Response("", { status: 404 });
  return new Response("", { status: 404 });
});

beforeEach(() => {
  _resetConfig();
  cache.clear();
  sharedKaputt = false;
  gesehen.length = 0;
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("PIN", () => {
  it("unbestätigt null, bestätigt der Token, unbekannt oder abgelaufen 'abgelaufen'", async () => {
    expect(await pinAbfragen(1, "c")).toBeNull();
    expect(await pinAbfragen(2, "c")).toBe("USERTOKEN");
    expect(await pinAbfragen(3, "c")).toBe("abgelaufen");
  });
});

describe("anmelden", () => {
  it("geteilte Person: Plex-ID, Name und genau die freigegebenen Bibliotheken", async () => {
    expect(await anmelden("USERTOKEN")).toEqual({ plexId: 4242, name: "Anna", libs: [1, 2] });
  });

  it("Owner: alle Bibliotheken; in der Sitzung admin", async () => {
    expect(await anmelden("OWNERTOKEN")).toEqual({ plexId: 1, name: "owner", libs: [1, 2, 5, 16] });
    expect(await bibliothekenVon(1)).toEqual({ libs: [1, 2, 5, 16], admin: true, filter: KEIN_FILTER });
  });

  it("Konto ohne den Plex-Server in den Ressourcen: kein Zugang", async () => {
    expect(await anmelden("FREMDTOKEN")).toBe("kein-zugang");
  });

  it("Server in den Ressourcen, aber nicht (mehr) in shared_servers: kein Zugang", async () => {
    const vorher = shared;
    shared = "<MediaContainer></MediaContainer>";
    try {
      expect(await anmelden("USERTOKEN")).toBe("kein-zugang");
    } finally {
      shared = vorher;
    }
  });

  it("neu Eingeladene warten nicht auf den Zwischenspeicher: frischer Abruf ersetzt ihn", async () => {
    const vorher = shared;
    shared = "<MediaContainer></MediaContainer>";
    await freigaben();
    shared = vorher;
    expect(await anmelden("USERTOKEN")).toMatchObject({ plexId: 4242 });
    expect(await bibliothekenVon(4242)).toEqual({ libs: [1, 2], admin: false, filter: KEIN_FILTER });
  });

  it("plex.tv-Aussetzer beim Login: alter Stand gilt weiter, andere Sitzungen bleiben", async () => {
    await freigaben();
    sharedKaputt = true;
    expect(await anmelden("USERTOKEN")).toMatchObject({ plexId: 4242, libs: [1, 2] });
    expect((await freigaben()).data?.nutzer[4242]).toEqual([1, 2]);
  });

  it("plex.tv-Aussetzer ohne jeden Stand: Fehler statt „kein Zugang“", async () => {
    sharedKaputt = true;
    await expect(anmelden("USERTOKEN")).rejects.toThrow("plex.tv nicht erreichbar");
  });

  it("der Token der Person geht nur an plex.tv, nie an den Plex-Server; der Admin-Token nie in eine URL", async () => {
    await anmelden("USERTOKEN");
    for (const g of gesehen) {
      if (g.token === "USERTOKEN") expect(g.url.startsWith(TV)).toBe(true);
      expect(g.url).not.toContain("TOKEN");
    }
  });
});
