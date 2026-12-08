import { describe, expect, it } from "vitest";
import { bereich, stufe } from "./stufen";

describe("Stufen der Heatmap", () => {
  it("ein Ausreißer drückt die übrigen Werte nicht in die unterste Stufe", () => {
    const werte = [...Array.from({ length: 40 }, (_, i) => 1 + (i % 8)), 200, 0, 0];
    const b = bereich(werte);
    expect(b).toEqual({ lo: 1, hi: 8 });
    expect(stufe(8, b)).toBe(4);
    expect(stufe(200, b)).toBe(4);
    expect(stufe(4, b)).toBe(2);
    expect(stufe(0, b)).toBe(0);
  });
  it("lauter gleiche Werte: alle oben, ohne Werte: leer", () => {
    expect(stufe(3, bereich([3, 3, 3]))).toBe(4);
    expect(bereich([0, 0])).toBeNull();
  });
});
