import { describe, expect, it } from "vitest";
import { BENOETIGTE_STUNDEN, balken, fensterAus, fensterVon, parseBadge, zustaende } from "./kuma";

/** Verfügbarkeit der letzten h Stunden bei Ausfall in den Stunden `aus` (1 = die letzte Stunde); Rest 100 % */
const u = (ausfall: Record<number, number>) => (h: number) => {
  let verloren = 0;
  for (let i = 1; i <= h; i++) verloren += 100 - (ausfall[i] ?? 100);
  return 100 - verloren / h;
};

describe("Kuma-Ableitung", () => {
  it("ohne Ausfall nur 100", () => {
    expect(balken(u({}), 24, 1).every((x) => x === 100)).toBe(true);
  });

  it("holt stündliche Werte aus kumulativen Fenstern zurück (ältester zuerst)", () => {
    // Stunde 3 vor jetzt: 50 %, Stunde 1 vor jetzt: 80 %
    const b = balken(u({ 3: 50, 1: 80 }), 6, 1);
    expect(b).toEqual([100, 100, 100, 50, 100, 80]);
  });

  it("Tagesbalken sind das Mittel der 24 Stunden", () => {
    // Tag 2 vor jetzt (Stunden 25 bis 48) komplett 90 %
    const aus: Record<number, number> = {};
    for (let h = 25; h <= 48; h++) aus[h] = 90;
    expect(balken(u(aus), 7, 24)).toEqual([100, 100, 100, 100, 100, 90, 100]);
  });

  it("klemmt Rundungsrauschen auf 0 bis 100", () => {
    const rauschen = (h: number) => (h === 24 ? 99.995 : 100.004);
    for (const x of balken(rauschen, 24, 1)) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
    }
  });

  it("fensterAus liefert 24, 7 und 30 Balken und pct aus dem ganzen Fenster", () => {
    const f = fensterAus(u({ 5: 0 }));
    expect(f["24h"].bars).toHaveLength(24);
    expect(f["7d"].bars).toHaveLength(7);
    expect(f["30d"].bars).toHaveLength(30);
    expect(f["24h"].pct).toBeCloseTo(100 - 100 / 24, 1);
    expect(f["24h"].bars[24 - 5]).toBe(0);
    expect(f["7d"].pct).toBeCloseTo(100 - 100 / 168, 1);
  });

  it("braucht 24 Stunden- und 30 Tagesfenster, 7 Tage steckt in den 30", () => {
    expect(BENOETIGTE_STUNDEN).toContain(168);
    expect(BENOETIGTE_STUNDEN).toContain(720);
    expect(BENOETIGTE_STUNDEN).toHaveLength(24 + 29);
  });

  it("liest den Wert aus dem Badge", () => {
    expect(parseBadge('<svg><title>Uptime (24h): 99.93%</title></svg>')).toBe(99.93);
    expect(() => parseBadge('<svg><title>Uptime (24h): N/A</title></svg>')).toThrow();
  });
});

describe("Kuma: ein Monitor ohne Messung bricht nicht alles", () => {
  const beat = (...status: number[]) => status.map((s) => ({ status: s, time: "x" }));

  it("zustaende: jeder Monitor für sich, fehlend oder kaputt heißt nur dieser „unbekannt“", () => {
    const roh = { heartbeatList: { "1": beat(1, 1), "2": beat(1, 0), "3": beat(3), "4": [], "5": "kaputt", "6": [{ status: "x" }] } };
    expect(zustaende(roh, ["1", "2", "3", "4", "5", "6", "7"])).toEqual({ "1": "up", "2": "down", "3": "up", "4": "unbekannt", "5": "unbekannt", "6": "unbekannt", "7": "unbekannt" });
  });
  it("zustaende: nur die gelisteten Monitore, Rest der Antwort wird ignoriert", () => {
    expect(zustaende({ heartbeatList: { "1": beat(1), "99": beat(0) } }, ["1"])).toEqual({ "1": "up" });
    expect(zustaende({ heartbeatList: { "1": beat(1) } }, [])).toEqual({});
  });
  it("zustaende: eine Antwort ohne Heartbeat-Liste ist ein Fehler der Quelle (Abruf scheitert, letzter Stand bleibt)", () => {
    expect(() => zustaende({}, ["1"])).toThrow();
    expect(() => zustaende(null, ["1"])).toThrow();
  });
  it("fensterVon: alle Stunden-Fenster da → Fenster, sonst null", () => {
    const voll = new Map<number, number | null>(BENOETIGTE_STUNDEN.map((h) => [h, 100]));
    expect(fensterVon(voll)?.["24h"].bars).toHaveLength(24);
    const luecke = new Map(voll).set(48, null);
    expect(fensterVon(luecke)).toBeNull();
    expect(fensterVon(new Map())).toBeNull();
  });
});
