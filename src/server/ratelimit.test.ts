import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, RateLimit } from "./ratelimit";

afterEach(() => vi.unstubAllEnvs());

describe("Rate-Begrenzung", () => {
  it("erlaubt den Stoß, dann nur noch nach Nachfüllrate", () => {
    const r = new RateLimit(3, 1);
    expect([1, 2, 3, 4].map(() => r.erlaubt("a", 0))).toEqual([true, true, true, false]);
    expect(r.erlaubt("a", 500)).toBe(false);
    expect(r.erlaubt("a", 1000)).toBe(true);
    expect(r.erlaubt("a", 1000)).toBe(false);
  });
  it("trennt Schlüssel und füllt nie über die Kapazität", () => {
    const r = new RateLimit(2, 1);
    r.erlaubt("a", 0);
    r.erlaubt("a", 0);
    expect(r.erlaubt("b", 0)).toBe(true);
    expect([1, 2, 3].map(() => r.erlaubt("a", 60_000))).toEqual([true, true, false]);
  });
  it("vergisst bei vollem Speicher den ältesten Schlüssel", () => {
    const r = new RateLimit(1, 0, 2);
    r.erlaubt("a", 0);
    r.erlaubt("b", 0);
    r.erlaubt("c", 0);
    // a wurde verdrängt und bekommt einen frischen Eimer
    expect(r.erlaubt("a", 0)).toBe(true);
    expect(r.erlaubt("c", 0)).toBe(false);
  });
  it.each([["", "198.51.100.3"], ["1", "198.51.100.3"], ["2", "198.51.100.2"], ["5", "198.51.100.1"], ["0", "unbekannt"]])(
    "IP bei FOYER_TRUSTED_PROXIES=%s", (proxies, ip) => {
      vi.stubEnv("FOYER_TRUSTED_PROXIES", proxies);
      expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 198.51.100.2, 198.51.100.3" }))).toBe(ip);
    },
  );
  it("ohne X-Forwarded-For nutzen alle denselben Schlüssel", () => {
    vi.stubEnv("FOYER_TRUSTED_PROXIES", "1");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("unbekannt");
    expect(clientIp(new Headers())).toBe("unbekannt");
  });
});
