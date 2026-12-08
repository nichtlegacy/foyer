import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const SECRET = "s".repeat(40);
let cookie: string | undefined;
let freigabenStand: string | undefined;
let freigabenOk: boolean;
let zuordnung: { libs: number[]; admin: boolean } | null;
let abgemeldet: number | null | Error;

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }) }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./plex", () => ({
  freigaben: async () => ({ ok: freigabenOk, data: {}, stand: freigabenStand }),
  bibliothekenVon: async () => zuordnung,
}));
vi.mock("./nutzer", () => ({
  abgemeldetAb: () => {
    if (abgemeldet instanceof Error) throw abgemeldet;
    return abgemeldet;
  },
}));

const { pruefeSitzung, sessionCookieOptionen } = await import("./session");
const { erzeugeSession } = await import("./sitzung");

const jetztS = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  vi.stubEnv("FOYER_SESSION_SECRET", SECRET);
  vi.stubEnv("FOYER_DATA", "");
  cookie = erzeugeSession({ p: 4242, n: "Anna", l: [1, 2, 5] }, SECRET);
  freigabenStand = new Date().toISOString();
  freigabenOk = true;
  zuordnung = { libs: [1, 2], admin: false };
  abgemeldet = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Sitzung prüfen", () => {
  it("gültig: Bibliotheken und Admin kommen aus den Freigaben, nie aus dem Cookie", async () => {
    expect(await pruefeSitzung()).toEqual({ session: { plexId: 4242, name: "Anna", thumb: "/img/avatar/4242", libs: [1, 2], admin: false } });
  });

  it("ohne, mit manipuliertem oder fremd signiertem Cookie: keine", async () => {
    cookie = undefined;
    expect(await pruefeSitzung()).toEqual({ session: null, grund: "keine" });
    cookie = erzeugeSession({ p: 1, n: "x", l: [] }, "f".repeat(40));
    expect(await pruefeSitzung()).toEqual({ session: null, grund: "keine" });
  });

  it("Freigabe entzogen: kein Zugang (die Seite /login sagt das)", async () => {
    zuordnung = null;
    expect(await pruefeSitzung()).toEqual({ session: null, grund: "kein-zugang" });
  });

  it("letzter Abgleich mit plex.tv älter als 6 h oder nie: niemand gilt als angemeldet", async () => {
    freigabenStand = new Date(Date.now() - 7 * 3600_000).toISOString();
    expect(await pruefeSitzung()).toEqual({ session: null, grund: "abgleich-fehlt" });
    freigabenStand = undefined;
    expect(await pruefeSitzung()).toEqual({ session: null, grund: "abgleich-fehlt" });
  });

  it("bei Plex.tv-Ausfall zählt die Frist seit dem letzten erfolgreichen Abgleich", async () => {
    vi.useFakeTimers();
    const abgleich = Date.now();
    freigabenStand = new Date(abgleich).toISOString();
    freigabenOk = false;
    vi.setSystemTime(abgleich + 6 * 3600_000);
    expect((await pruefeSitzung()).session?.plexId).toBe(4242);
    vi.setSystemTime(abgleich + 6 * 3600_000 + 1);
    expect(await pruefeSitzung()).toEqual({ session: null, grund: "abgleich-fehlt" });
  });

  it("ohne Geheimnis keine Sitzung", async () => {
    vi.stubEnv("FOYER_SESSION_SECRET", "kurz");
    expect((await pruefeSitzung()).session).toBeNull();
  });

  it("„Auf allen Geräten abmelden“ macht ältere Sitzungen ungültig, neuere bleiben", async () => {
    abgemeldet = jetztS();
    cookie = erzeugeSession({ p: 4242, n: "Anna", l: [] }, SECRET, jetztS() - 60);
    expect((await pruefeSitzung()).session).toBeNull();
    cookie = erzeugeSession({ p: 4242, n: "Anna", l: [] }, SECRET, jetztS() + 1);
    expect((await pruefeSitzung()).session).not.toBeNull();
  });

  it("Datenbank nicht lesbar: keine Sitzung und eine Logmeldung ohne Werte", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    abgemeldet = new Error("interner Pfad");
    for (let i = 0; i < 2; i++) expect((await pruefeSitzung()).session).toBeNull();
    expect(log.mock.calls).toEqual([["[session] Sign-out state is not readable"]]);
  });

  it("Fixture-Modus nie in Produktion", async () => {
    vi.stubEnv("FOYER_DATA", "fixtures");
    vi.stubEnv("NODE_ENV", "production");
    cookie = undefined;
    expect((await pruefeSitzung()).session).toBeNull();
    vi.stubEnv("NODE_ENV", "test");
    expect((await pruefeSitzung()).session?.admin).toBe(true);
  });

  it("Cookie: HttpOnly, SameSite=Lax, Pfad /, 30 Tage, Secure in Produktion", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(sessionCookieOptionen()).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 3600 });
    vi.stubEnv("NODE_ENV", "test");
  });

  it("Cookie ohne Secure nur mit FOYER_ALLOW_HTTP=true und http-Adresse; hinter https bleibt Secure", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("FOYER_PUBLIC_URL", "http://192.168.1.10:3310");
    expect(sessionCookieOptionen().secure).toBe(true);
    vi.stubEnv("FOYER_ALLOW_HTTP", "true");
    expect(sessionCookieOptionen().secure).toBe(false);
    vi.stubEnv("FOYER_PUBLIC_URL", "https://foyer.example.com");
    expect(sessionCookieOptionen().secure).toBe(true);
  });
});
