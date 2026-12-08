import { describe, expect, it } from "vitest";
import { auswahl, gesehenAus, MAX, MIN, reihenfolge } from "./karussell";
import type { Slide } from "./typen";

const TAG = 86400;
const jetzt = 1_800_000_000;
const kand = (n: number, alterTage: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ id: i, addedAt: jetzt - alterTage(i) * TAG }));

describe("Karussell: Auswahl", () => {
  it("alles aus 30 Tagen, neueste zuerst", () => {
    const r = auswahl(kand(50, (i) => i), jetzt); // 0 bis 49 Tage alt
    expect(r).toHaveLength(31); // 0 bis 30 Tage
    expect(r[0].id).toBe(0);
  });
  it("zu wenig in 30 Tagen: mit Älteren auf MIN auffüllen", () => {
    expect(auswahl(kand(40, (i) => (i < 5 ? i : 40 + i)), jetzt)).toHaveLength(MIN);
  });
  it("höchstens MAX", () => {
    expect(auswahl(kand(200, () => 1), jetzt)).toHaveLength(MAX);
  });
});

const slide = (k: string, typ: "movie" | "show", hinzugefuegt: number): Slide => ({ ratingKey: k, titel: k, meta: "", summary: null, art: "", poster: "", typ, hinzugefuegt });
// f0 ist am frischesten, dann absteigend; Filme f*, Serien s*
const alle = [...Array.from({ length: 12 }, (_, i) => slide(`f${i}`, "movie", 1000 - i)), ...Array.from({ length: 12 }, (_, i) => slide(`s${i}`, "show", 900 - i))];

describe("Karussell: Reihenfolge", () => {
  it("beginnt mit einem der 10 frischesten, alle kommen genau einmal vor", () => {
    for (const z of [0, 0.5, 0.99]) {
      const r = reihenfolge(alle, [], () => z);
      expect(["f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9"]).toContain(r[0].ratingKey);
      expect(new Set(r.map((x) => x.ratingKey)).size).toBe(alle.length);
    }
  });
  it("Filme und Serien im Wechsel, solange beide da sind", () => {
    const r = reihenfolge(alle, [], Math.random);
    for (let i = 0; i < 20; i++) expect(r[i].typ).not.toBe(r[i + 1].typ);
  });
  it("zuletzt gezeigte ans Ende, älteste zuerst; der Anfang ist nie ein gezeigter", () => {
    const r = reihenfolge(alle, ["f0", "f1", "s3"], Math.random);
    expect(r.slice(-3).map((x) => x.ratingKey)).toEqual(["f0", "f1", "s3"]);
    expect(["f0", "f1", "s3"]).not.toContain(r[0].ratingKey);
  });
  it("Cookie: nur harmlose Schlüssel", () => {
    expect(gesehenAus("12.fx3.<script>.a b")).toEqual(["12", "fx3"]);
    expect(gesehenAus(undefined)).toEqual([]);
  });
});
