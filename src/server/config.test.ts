import { describe, expect, it, vi } from "vitest";
import { publicBase } from "./auth-hilfe";
import { ConfigError, einstellungenSchreibbar, klartextHttp, loadConfig, oeffentlicheUrlOk, spracheConfig } from "./config";
import { RateLimit } from "./ratelimit";

const voll = {
  PLEX_URL: "http://plex:32400", PLEX_TOKEN: "t", TAUTULLI_URL: "http://tautulli:8181", TAUTULLI_KEY: "k",
  FOYER_SESSION_SECRET: "x".repeat(32), FOYER_PUBLIC_URL: "https://guide.example",
};

/** Namen der Variablen aus der Fehlermeldung */
function fehler(env: Record<string, string | undefined>): string {
  try {
    loadConfig(env);
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as Error).message;
  }
  return "";
}

describe("Konfiguration", () => {
  it("liest die Umgebung und füllt Standardwerte; Kuma und Seerr sind optional", () => {
    const c = loadConfig(voll);
    expect(c.KUMA_URL).toBeUndefined();
    expect(c.KUMA_SLUG).toBeUndefined();
    expect(c.SEERR_URL).toBeUndefined();
    expect(c.FOYER_CACHE_MAX_MB).toBe(1024);
    expect(c.FOYER_PUBLIC_URL).toBe("https://guide.example");
    expect(c.FOYER_TRUSTED_PROXIES).toBe(1);
  });
  it("leere optionale Variablen gelten als nicht gesetzt", () => {
    expect(loadConfig({
      ...voll,
      PLEX_TV_URL: "", PLEX_MACHINE_ID: "", SEERR_URL: "", SEERR_KEY: "", KUMA_URL: "", KUMA_SLUG: "",
      FOYER_CONFIG: "", FOYER_CACHE_DIR: "", FOYER_CACHE_MAX_MB: "", FOYER_AUFWAERMEN: "", FOYER_TRUSTED_PROXIES: "",
    })).toEqual(loadConfig(voll));
  });
  it.each(["PLEX_URL", "PLEX_TV_URL", "TAUTULLI_URL", "SEERR_URL", "KUMA_URL"])("%s erlaubt nur HTTP(S) ohne Benutzerinfo", (name) => {
    const env = { ...voll, SEERR_URL: "https://seerr.test", SEERR_KEY: "k", KUMA_URL: "https://kuma.test", KUMA_SLUG: "status" };
    expect(fehler({ ...env, [name]: "ftp://quelle.test" })).toBe(`Konfiguration unvollständig: ${name}`);
    expect(fehler({ ...env, [name]: "https://beispiel:passwort@quelle.test" })).toBe(`Konfiguration unvollständig: ${name}`);
  });
  it("FOYER_TRUSTED_PROXIES akzeptiert ganze Zahlen ab 0", () => {
    for (const n of [0, 2]) expect(loadConfig({ ...voll, FOYER_TRUSTED_PROXIES: String(n) }).FOYER_TRUSTED_PROXIES).toBe(n);
    for (const roh of ["-1", "1.5", "  ", "2e1", "abc"]) {
      expect(fehler({ ...voll, FOYER_TRUSTED_PROXIES: roh })).toBe("Konfiguration unvollständig: FOYER_TRUSTED_PROXIES");
    }
  });
  it("nennt fehlende Variablen, nie Werte", () => {
    const m = fehler({ ...voll, PLEX_TOKEN: undefined, FOYER_SESSION_SECRET: "geheim-aber-kurz" });
    expect(m).toContain("PLEX_TOKEN");
    expect(m).toContain("FOYER_SESSION_SECRET");
    expect(m).not.toContain("geheim-aber-kurz");
  });
  it("Kuma und Seerr nur paarweise", () => {
    expect(fehler({ ...voll, KUMA_URL: "https://kuma.example", KUMA_SLUG: "status" })).toBe("");
    expect(fehler({ ...voll, SEERR_URL: "https://seerr.example", SEERR_KEY: "k" })).toBe("");
    expect(fehler({ ...voll, KUMA_URL: "https://kuma.example" })).toContain("KUMA_SLUG");
    expect(fehler({ ...voll, KUMA_SLUG: "status" })).toContain("KUMA_URL");
    expect(fehler({ ...voll, SEERR_URL: "https://seerr.example" })).toContain("SEERR_KEY");
    expect(fehler({ ...voll, SEERR_KEY: "geheim" })).toContain("SEERR_URL");
    expect(fehler({ ...voll, SEERR_KEY: "geheim" })).not.toContain("geheim");
  });
  it("FOYER_PUBLIC_URL fehlt oder ist kein Origin: Fehler mit dem Namen", () => {
    expect(fehler({ ...voll, FOYER_PUBLIC_URL: undefined })).toContain("FOYER_PUBLIC_URL");
    expect(fehler({ ...voll, FOYER_PUBLIC_URL: "https://guide.example/pfad" })).toContain("FOYER_PUBLIC_URL");
  });
  it("FOYER_PUBLIC_URL wird zum Origin ohne Schrägstrich", () => {
    expect(loadConfig({ ...voll, FOYER_PUBLIC_URL: "https://guide.example/" }).FOYER_PUBLIC_URL).toBe("https://guide.example");
  });
});

describe("Öffentliche Adresse", () => {
  it("Weiterleitungen verwenden bei ungültiger Konfiguration den Origin der Anfrage", () => {
    vi.stubEnv("FOYER_PUBLIC_URL", "");
    try {
      const request = new Request("https://foyer.test/api/auth/logout", {
        headers: { host: "intern.test", "x-forwarded-host": "proxy.test", "x-forwarded-proto": "http" },
      });
      expect(publicBase(request)).toBe("https://foyer.test");
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("nur Origin: kein Pfad, keine Anfrage, kein Fragment, keine Zugangsdaten", () => {
    for (const ok of ["https://guide.example", "https://guide.example/", "https://guide.example:8443"]) expect(oeffentlicheUrlOk(ok, true), ok).toBe(true);
    for (const falsch of ["https://guide.example/a", "https://guide.example/?x=1", "https://guide.example/#a", "https://u:p@guide.example", "guide.example", "ftp://guide.example", "javascript:alert(1)", ""]) {
      expect(oeffentlicheUrlOk(falsch, true), falsch).toBe(false);
    }
  });
  it("in Produktion nur https, außer Loopback (lokale Tests); sonst auch http", () => {
    expect(oeffentlicheUrlOk("http://guide.example", true)).toBe(false);
    expect(oeffentlicheUrlOk("http://192.168.1.10:3310", true)).toBe(false);
    expect(oeffentlicheUrlOk("http://127.0.0.1:3399", true)).toBe(true);
    expect(oeffentlicheUrlOk("http://localhost:3310", true)).toBe(true);
    expect(oeffentlicheUrlOk("http://192.168.1.10:3310", false)).toBe(true);
  });
  it("mit FOYER_ALLOW_HTTP in Produktion auch http für jeden Host, sonst unverändert streng", () => {
    expect(oeffentlicheUrlOk("http://192.168.1.10:3310", true, true)).toBe(true);
    expect(oeffentlicheUrlOk("http://guide.example", true, true)).toBe(true);
    expect(oeffentlicheUrlOk("http://192.168.1.10:3310/pfad", true, true)).toBe(false);
    expect(oeffentlicheUrlOk("ftp://192.168.1.10", true, true)).toBe(false);
    expect(oeffentlicheUrlOk("http://192.168.1.10:3310", true, false)).toBe(false);
  });
  it("FOYER_ALLOW_HTTP: Standard aus, nur true oder false gelten, Cookie-Klartext nur mit http-Adresse", () => {
    const lan = { ...voll, FOYER_PUBLIC_URL: "http://192.168.1.10:3310" };
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(loadConfig(voll).FOYER_ALLOW_HTTP).toBe(false);
      expect(fehler(lan)).toBe("Konfiguration unvollständig: FOYER_PUBLIC_URL");
      expect(loadConfig({ ...lan, FOYER_ALLOW_HTTP: "true" }).FOYER_PUBLIC_URL).toBe("http://192.168.1.10:3310");
      expect(fehler({ ...lan, FOYER_ALLOW_HTTP: "1" })).toBe("Konfiguration unvollständig: FOYER_ALLOW_HTTP");
      expect(klartextHttp({ ...lan, FOYER_ALLOW_HTTP: "true" })).toBe(true);
      expect(klartextHttp(lan)).toBe(false);
      expect(klartextHttp({ ...voll, FOYER_ALLOW_HTTP: "true" })).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("FOYER_SETTINGS_UI", () => {
  it("Standard und leer: Schreiben erlaubt; nur true oder false sind gültig, jeder andere Wert sperrt (und ist ein Startfehler)", () => {
    expect(loadConfig(voll).FOYER_SETTINGS_UI).toBe(true);
    expect(loadConfig({ ...voll, FOYER_SETTINGS_UI: "" }).FOYER_SETTINGS_UI).toBe(true);
    expect(loadConfig({ ...voll, FOYER_SETTINGS_UI: "false" }).FOYER_SETTINGS_UI).toBe(false);
    expect(fehler({ ...voll, FOYER_SETTINGS_UI: "no" })).toBe("Konfiguration unvollständig: FOYER_SETTINGS_UI");
    expect([undefined, "", "true"].map((v) => einstellungenSchreibbar({ FOYER_SETTINGS_UI: v }))).toEqual([true, true, true]);
    expect(["false", "no", "1", "TRUE"].map((v) => einstellungenSchreibbar({ FOYER_SETTINGS_UI: v }))).toEqual([false, false, false, false]);
  });
});

describe("Rate-Begrenzung", () => {
  it("lässt den Stoß zu, sperrt danach und füllt mit der Zeit nach", () => {
    const r = new RateLimit(3, 1);
    expect([1, 2, 3, 4].map(() => r.erlaubt("ip", 0))).toEqual([true, true, true, false]);
    expect(r.erlaubt("andere", 0)).toBe(true);
    expect(r.erlaubt("ip", 1500)).toBe(true);
    expect(r.erlaubt("ip", 1500)).toBe(false);
  });
});

describe("Sprache und Zeitzone", () => {
  it("Standard: Deutsch in Berlin, in beiden Wegen", () => {
    expect(spracheConfig({})).toEqual({ locale: "de", zeitzone: "Europe/Berlin" });
    const c = loadConfig(voll);
    expect([c.FOYER_LOCALE, c.FOYER_TIMEZONE]).toEqual(["de", "Europe/Berlin"]);
  });
  it("leere Werte gelten als nicht gesetzt (wie bei den übrigen Variablen)", () => {
    expect(spracheConfig({ FOYER_LOCALE: "", FOYER_TIMEZONE: "" })).toEqual({ locale: "de", zeitzone: "Europe/Berlin" });
  });
  it("die Zeitzone ist unabhängig von der Sprache und von TZ", () => {
    expect(spracheConfig({ FOYER_TIMEZONE: "America/New_York", TZ: "Asia/Tokyo" })).toEqual({ locale: "de", zeitzone: "America/New_York" });
  });
  it("unbekannte Sprache und ungültige Zeitzone: Startfehler mit Variablenname, ohne Wert", () => {
    for (const [name, wert] of [["FOYER_LOCALE", "klingonisch"], ["FOYER_TIMEZONE", "Mars/Olympus"]]) {
      expect(() => spracheConfig({ [name]: wert })).toThrow(ConfigError);
      expect(() => spracheConfig({ [name]: wert })).toThrow(name);
      expect(() => spracheConfig({ [name]: wert })).not.toThrow(new RegExp(wert));
      expect(fehler({ ...voll, [name]: wert })).toContain(name);
      expect(fehler({ ...voll, [name]: wert })).not.toContain(wert);
    }
  });
});
