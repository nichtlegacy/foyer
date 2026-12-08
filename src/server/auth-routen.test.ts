import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { merken } from "./ruecksprung";
import { erzeugePin, erzeugeSession, SESSION_COOKIE, verifySession } from "./sitzung";

const mocks = vi.hoisted(() => ({
  holen: vi.fn(),
  setzen: vi.fn(),
  pinAbfragen: vi.fn(),
  anmelden: vi.fn(),
  ueberallAbmelden: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.holen, set: mocks.setzen }) }));
vi.mock("./plex", () => ({ pinAbfragen: mocks.pinAbfragen, anmelden: mocks.anmelden }));
vi.mock("./nutzer", () => ({ ueberallAbmelden: mocks.ueberallAbmelden, zielNachLogin: () => "/", brauchtOnboarding: () => false }));
vi.mock("./session", async (orig) => ({ ...(await orig<typeof import("./session")>()), getSession: async () => null }));

const { POST: pruefen } = await import("@/app/api/auth/pruefen/route");
const { POST: logout } = await import("@/app/api/auth/logout/route");
const SECRET = "s".repeat(40);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("FOYER_DATA", "");
  vi.stubEnv("FOYER_SESSION_SECRET", SECRET);
  vi.stubEnv("FOYER_TRUSTED_PROXIES", "1");
  mocks.anmelden.mockResolvedValue({ plexId: 7, name: "Test", libs: [1] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("Plex-Rücksprung ohne PIN-Cookie", () => {
  const anfrage = (w: string, bestaetigen = false, ip = "198.51.100.2") => new Request(`https://foyer.test/api/auth/pruefen${bestaetigen ? "" : `?w=${w}`}`, {
    method: "POST",
    headers: { "x-forwarded-for": ip },
    body: bestaetigen ? new URLSearchParams({ w, bestaetigen: "1" }) : undefined,
  });

  it("die Abfrage zeigt nur das Konto, zwei gleichzeitige Bestätigungen stellen nur eine Sitzung aus", async () => {
    mocks.pinAbfragen.mockResolvedValue("test-token");
    const w = merken(13, "TestPIN");
    expect(await (await pruefen(anfrage(w, true))).json()).toEqual({ status: "abgelaufen" });
    for (let i = 0; i < 2; i++) {
      expect(await (await pruefen(anfrage(w))).json()).toEqual({ status: "bestaetigen", name: "Test" });
    }
    expect(mocks.setzen).not.toHaveBeenCalled();
    const abfragen = await Promise.all([pruefen(anfrage(w, true)), pruefen(anfrage(w, true))]);
    const antworten = await Promise.all(abfragen.map((r) => r.json()));
    expect(antworten.map((r) => r.status).sort()).toEqual(["abgelaufen", "ok"]);
    expect(antworten.find((r) => r.status === "ok").hier).toBe(true);
    expect(mocks.anmelden).toHaveBeenCalledTimes(1);
    const sitzungen = mocks.setzen.mock.calls.filter(([name]) => name === SESSION_COOKIE);
    expect(sitzungen).toHaveLength(1);
    expect(verifySession(sitzungen[0][1], SECRET)).toMatchObject({ p: 7, n: "Test" });
  });

  it("unbestätigte PIN verbraucht den Schlüssel nicht, nach fünf Minuten verfällt er", async () => {
    vi.useFakeTimers();
    const beginn = Date.now();
    const w = merken(17, "TestPIN");
    const request = () => anfrage(w, false, "198.51.100.3");
    mocks.pinAbfragen.mockResolvedValue(null);
    expect(await (await pruefen(request())).json()).toEqual({ status: "wartet" });
    vi.setSystemTime(beginn + 5 * 60_000 - 1);
    mocks.pinAbfragen.mockResolvedValue("test-token");
    expect(await (await pruefen(request())).json()).toEqual({ status: "bestaetigen", name: "Test" });
    vi.setSystemTime(beginn + 5 * 60_000);
    expect(await (await pruefen(anfrage(w, true, "198.51.100.3"))).json()).toEqual({ status: "abgelaufen" });
    expect(await (await pruefen(request())).json()).toEqual({ status: "abgelaufen" });
    expect(mocks.pinAbfragen).toHaveBeenCalledTimes(2);
    expect(mocks.setzen).not.toHaveBeenCalled();
  });

  it("nur das zugehörige PIN-Cookie schließt die Anmeldung sofort ab", async () => {
    const w = merken(19, "TestPIN");
    const fremd = merken(20, "AnderePIN");
    mocks.pinAbfragen.mockResolvedValue("test-token");
    mocks.holen.mockReturnValue({ value: erzeugePin({ id: 20, code: "AnderePIN", w: fremd }, SECRET) });
    expect(await (await pruefen(anfrage(w))).json()).toEqual({ status: "bestaetigen", name: "Test" });
    expect(mocks.pinAbfragen).toHaveBeenLastCalledWith(19, "TestPIN");
    expect(mocks.setzen).not.toHaveBeenCalled();
    mocks.holen.mockReturnValue({ value: erzeugePin({ id: 19, code: "TestPIN", w }, SECRET) });
    expect(await (await pruefen(anfrage(w))).json()).toEqual({ status: "ok", ziel: "/" });
    expect(mocks.setzen.mock.calls.filter(([name]) => name === SESSION_COOKIE)).toHaveLength(1);
    mocks.holen.mockReturnValue(undefined);
    expect(await (await pruefen(anfrage(w, true))).json()).toEqual({ status: "abgelaufen" });
  });
});

it("fehlgeschlagener Widerruf auf allen Geräten liefert 503 und löscht die lokalen Cookies", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const cookie = erzeugeSession({ p: 7, n: "Test", l: [1] }, SECRET);
  mocks.holen.mockReturnValue({ value: cookie });
  mocks.ueberallAbmelden.mockImplementation(() => { throw new Error("interner Pfad"); });
  for (let i = 0; i < 2; i++) {
    const r = await logout(new Request("https://foyer.test/api/auth/logout", { method: "POST", body: new URLSearchParams({ ueberall: "1" }) }));
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.cookies.get(SESSION_COOKIE)).toMatchObject({ value: "", maxAge: 0 });
    expect((await r.json()).fehler).toContain("Abmelden auf allen Geräten fehlgeschlagen");
  }
  expect(log.mock.calls).toEqual([["[logout] Signing out on all devices could not be saved"]]);
});
