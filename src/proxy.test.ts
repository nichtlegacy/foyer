import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { erzeugeSession, SESSION_TTL_S } from "@/server/sitzung";

const { pruefeCookie } = vi.hoisted(() => ({ pruefeCookie: vi.fn() }));
vi.mock("@/server/session", () => ({ pruefeCookie }));
const { proxy, config, istOeffentlich, anmeldeZiel, hatSitzung } = await import("./proxy");
const SECRET = "nur-ein-test-geheimnis-".repeat(2);
const token = (secret = SECRET, now = Math.floor(Date.now() / 1000)) => erzeugeSession({ p: 42, n: "Test", l: [1] }, secret, now);
const anfrage = (pfad: string, cookie?: string, headers = {}, method = "GET") => new NextRequest(new URL(pfad, "https://guide.test"), {
  method, headers: { host: "guide.test", ...(cookie ? { cookie: `foyer_session=${cookie}` } : {}), ...headers },
});

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("FOYER_DATA", "");
  vi.stubEnv("FOYER_SESSION_SECRET", SECRET);
  vi.stubEnv("FOYER_PUBLIC_URL", "https://guide.test");
  pruefeCookie.mockReset().mockResolvedValue({ session: { plexId: 42 } });
});
afterEach(() => vi.unstubAllEnvs());

const AUTH = ["/api/auth/pin", "/api/auth/pruefen", "/api/auth/logout"];
const OEFFENTLICH = ["/login", "/login/fertig", "/api/health",
  "/_next/static/chunks/app.js", "/favicon.ico", "/icon.svg", "/apple-icon.png", "/icon-192.png", "/icon-maskable-512.png",
  "/manifest.webmanifest", "/robots.txt", "/opengraph-image.png", "/marken/plex.svg"];
const GESCHUETZT = ["/", "/hilfe", "/hilfe/4k-hdr", "/geraete/lg", "/bibliothek", "/admin", "/login/anderes", "/login.xml",
  "/api/auth/anderes", "/api/live", "/img/1/art", "/wunschbild/a.jpg", "/sitemap.xml", "/anleitungen/lg/1.webp",
  "/hilfe/konto/1.webp", "/onboarding/guide-start.webp", "/marken/infuse.svg", "/fixtures/avatar.webp",
  "/_next/image?url=%2Fanleitungen%2Flg%2F1.webp&w=640&q=75", "/_next/data/build/hilfe.json", "/unbekannt.jpg"];

describe("Proxy: ausdrückliche Allowlist", () => {
  it.each(OEFFENTLICH)("%s ist ohne Sitzung erreichbar, auch ohne Secret", async (pfad) => {
    vi.stubEnv("FOYER_SESSION_SECRET", "");
    expect(istOeffentlich(pfad, "GET")).toBe(true);
    expect((await proxy(anfrage(pfad))).status).toBe(200);
    expect(pruefeCookie).not.toHaveBeenCalled();
  });
  it.each(GESCHUETZT)("%s bleibt gesperrt", async (pfad) => {
    expect(istOeffentlich(new URL(pfad, "https://guide.test").pathname, "GET")).toBe(false);
    const res = await proxy(anfrage(pfad));
    expect([307, 401, 404]).toContain(res.status);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
  it("Matcher umfasst Bilder, RSC und Prefetch, auch mit manipulierten Anfrageköpfen", () => {
    for (const url of GESCHUETZT) for (const headers of [{}, { "next-router-prefetch": "1", purpose: "prefetch", rsc: "1" }]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url, headers }), url).toBe(true);
    }
  });
});

describe("Proxy: Herkunft und Methode bei Schreibanfragen", () => {
  it.each(AUTH)("%s nimmt POST nach Origin-Prüfung an", async (pfad) => {
    expect((await proxy(anfrage(pfad))).status).toBe(401);
    expect((await proxy(anfrage(pfad, undefined, { origin: "https://guide.test", "x-forwarded-host": "intern.test" }, "POST"))).status).toBe(200);
    for (const origin of ["https://fremd.test", "http://guide.test", "https://guide.test:8443", "null"]) {
      expect((await proxy(anfrage(pfad, undefined, { origin, "x-forwarded-host": new URL(origin === "null" ? "https://guide.test" : origin).host }, "POST"))).status).toBe(403);
    }
  });
  it("fehlender Origin sperrt same-site und cross-site, null nur mit same-origin zulässig", async () => {
    for (const site of ["same-site", "cross-site"]) {
      expect((await proxy(anfrage(AUTH[2], undefined, { "sec-fetch-site": site }, "POST"))).status).toBe(403);
    }
    expect((await proxy(anfrage(AUTH[2], undefined, { origin: "null", "sec-fetch-site": "same-origin" }, "POST"))).status).toBe(200);
  });
  it("POST auf die Login-Seiten geht ohne Sitzung nicht an den Action-Dispatcher", async () => {
    for (const pfad of ["/login", "/login/fertig"]) {
      expect((await proxy(anfrage(pfad, undefined, { origin: "https://guide.test", "next-action": "test" }, "POST"))).status).toBe(404);
    }
  });
  it("Loopback in Produktion und die eigene Adresse im Fixture-Modus", async () => {
    vi.stubEnv("FOYER_PUBLIC_URL", "http://127.0.0.1:3399");
    expect((await proxy(anfrage(AUTH[2], undefined, { origin: "http://127.0.0.1:3399" }, "POST"))).status).toBe(200);
    vi.stubEnv("FOYER_PUBLIC_URL", "");
    vi.stubEnv("FOYER_DATA", "fixtures");
    vi.stubEnv("NODE_ENV", "development");
    expect((await proxy(anfrage("/willkommen", undefined, { origin: "https://guide.test" }, "POST"))).status).toBe(200);
  });
});

describe("Proxy: Sitzung und Login-Ziel", () => {
  it("gültiges Cookie erlaubt die Anfrage erst nach voller Prüfung", async () => {
    const t = token();
    expect(hatSitzung(t)).toBe(true);
    const res = await proxy(anfrage("/hilfe", t, { "x-foyer-pfad": "/login", "x-foyer-ziel": "https://evil.test", "x-nonce": "fremd" }));
    expect(res.status).toBe(200);
    expect(pruefeCookie).toHaveBeenCalledWith(t);
    expect(res.headers.get("x-middleware-request-x-foyer-pfad")).toBe("/hilfe");
    expect(res.headers.get("x-middleware-request-x-foyer-ziel")).toBe("/login?next=%2Fhilfe");
    expect(res.headers.get("x-middleware-request-x-nonce")).not.toBe("fremd");
    expect(res.headers.get("content-security-policy")).toContain("'nonce-");
  });
  it("fehlendes, kaputtes, abgelaufenes und fremd signiertes Cookie scheitert vor der vollen Prüfung", async () => {
    for (const t of [undefined, "kaputt", token() + "x", token("fremd".repeat(9)), token(SECRET, Math.floor(Date.now() / 1000) - SESSION_TTL_S)]) {
      expect(hatSitzung(t)).toBe(false);
      expect((await proxy(anfrage("/hilfe", t))).status).toBe(307);
    }
    expect(pruefeCookie).not.toHaveBeenCalled();
  });
  it("ohne Secret bleibt auch ein korrektes Cookie gesperrt; Fixture-Modus öffnet Produktion nie", async () => {
    const t = token();
    vi.stubEnv("FOYER_SESSION_SECRET", "");
    vi.stubEnv("FOYER_DATA", "fixtures");
    expect((await proxy(anfrage("/", t))).status).toBe(307);
    vi.stubEnv("FOYER_SESSION_SECRET", "kurz");
    expect((await proxy(anfrage("/", t))).status).toBe(307);
    vi.stubEnv("NODE_ENV", "development");
    expect((await proxy(anfrage("/"))).status).toBe(200);
  });
  it("entzogene Freigabe oder widerrufene Sitzung sperrt auch statische Bilder und RSC-Prefetch", async () => {
    pruefeCookie.mockResolvedValue({ session: null });
    for (const pfad of ["/hilfe", "/anleitungen/lg/1.webp", "/_next/image?url=%2Fanleitungen%2Flg%2F1.webp"]) {
      const res = await proxy(anfrage(pfad, token(), { rsc: "1", "next-router-prefetch": "1", "x-foyer-pfad": "/login" }));
      expect([307, 404]).toContain(res.status);
      expect(await res.text()).toBe("");
    }
  });
  it("next bleibt intern, Query bleibt erhalten, _rsc fällt weg", async () => {
    const res = await proxy(anfrage("/hilfe/4k-hdr?teil=2&_rsc=intern"));
    expect(res.headers.get("location")).toBe("https://guide.test/login?next=%2Fhilfe%2F4k-hdr%3Fteil%3D2");
    expect(anmeldeZiel(new URL("https://guide.test//evil.test"))).toBe("/login?next=%2F");
    expect(anmeldeZiel(new URL("https://guide.test/%2f%2fevil.test"))).toBe("/login?next=%2F%252f%252fevil.test");
  });
  it("APIs geben 401, Bilder 404, Schreibanfragen leeren Fehler statt Login-Weiterleitung", async () => {
    expect((await proxy(anfrage("/api/live"))).status).toBe(401);
    expect((await proxy(anfrage("/img/1/poster"))).status).toBe(404);
    expect((await proxy(anfrage("/willkommen", undefined, {}, "POST"))).status).toBe(404);
  });
});
