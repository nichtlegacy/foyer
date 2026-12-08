import { describe, expect, it } from "vitest";
import { FREIGABEN_MAX_ALTER_MS, freigabenFrisch, SESSION_TTL_S, erzeugePin, erzeugeSession, signiere, verifyPin, verifySession } from "./sitzung";

const secret = "s".repeat(40);
const anderes = "t".repeat(40);
const daten = { p: 123, n: "Test", l: [1, 2, 3] };

describe("Sitzung", () => {
  it("signiert und prüft", () => {
    const t = erzeugeSession(daten, secret, 1000);
    expect(verifySession(t, secret, 1000)).toEqual({ ...daten, i: 1000 });
  });

  it("lehnt manipulierte Nutzdaten ab", () => {
    const t = erzeugeSession(daten, secret, 1000);
    const [payload, sig] = t.split(".");
    const fremd = Buffer.from(JSON.stringify({ ...daten, l: [1, 2, 3, 99], i: 1000 })).toString("base64url");
    expect(verifySession(`${fremd}.${sig}`, secret, 1000)).toBeNull();
    expect(verifySession(`${payload}.${sig.slice(0, -2)}AA`, secret, 1000)).toBeNull();
  });

  it("lehnt falsches Geheimnis, kurzes Geheimnis und Müll ab", () => {
    const t = erzeugeSession(daten, secret, 1000);
    expect(verifySession(t, anderes, 1000)).toBeNull();
    expect(verifySession(t, "kurz", 1000)).toBeNull();
    for (const x of ["", "abc", "a.b.c", ".", undefined, null]) expect(verifySession(x, secret, 1000)).toBeNull();
  });

  it("lehnt abgelaufene und aus der Zukunft stammende ab", () => {
    const t = erzeugeSession(daten, secret, 1000);
    expect(verifySession(t, secret, 1000 + SESSION_TTL_S - 1)).not.toBeNull();
    expect(verifySession(t, secret, 1000 + SESSION_TTL_S)).toBeNull();
    expect(verifySession(t, secret, 100)).toBeNull();
  });

  it("lehnt richtig signierte, aber falsch geformte Daten ab", () => {
    expect(verifySession(signiere({ p: "1", n: "x", l: [], i: 1000 }, secret), secret, 1000)).toBeNull();
    expect(verifySession(signiere({ p: 1, n: "x", l: ["a"], i: 1000 }, secret), secret, 1000)).toBeNull();
  });

  it("PIN-Cookie: gültig, abgelaufen, fremd signiert", () => {
    const pin = { id: 7, code: "abcd", w: "a".repeat(24) };
    const t = erzeugePin(pin, secret, 1000);
    expect(verifyPin(t, secret, 1000)).toMatchObject(pin);
    expect(verifyPin(t, secret, 1000 + 601)).toBeNull();
    expect(verifyPin(t, anderes, 1000)).toBeNull();
    // ein Sitzungs-Cookie ist keine PIN
    expect(verifyPin(erzeugeSession(daten, secret, 1000), secret, 1000)).toBeNull();
  });
});

describe("Freigabe-Abgleich", () => {
  it("Sitzung gilt nur mit einem Abgleich, der höchstens 6 h alt ist", () => {
    const jetzt = Date.parse("2026-11-08T12:00:00Z");
    expect(freigabenFrisch(undefined, jetzt)).toBe(false);
    expect(freigabenFrisch(new Date(jetzt - FREIGABEN_MAX_ALTER_MS).toISOString(), jetzt)).toBe(true);
    expect(freigabenFrisch(new Date(jetzt - FREIGABEN_MAX_ALTER_MS - 1000).toISOString(), jetzt)).toBe(false);
    expect(freigabenFrisch(new Date(jetzt - 29 * 86400_000).toISOString(), jetzt)).toBe(false);
  });
});
