import { describe, expect, it } from "vitest";
import { KEIN_FILTER, parseFilter, type InhaltsFilter } from "@/lib/inhaltsfilter";
import { kombinationen } from "./aufwaermen";

const ohne4k: InhaltsFilter = { ...KEIN_FILTER, movie: parseFilter("label!=4K") };
const f = { adminId: 1, nutzer: { 1: null, 2: [1, 2], 3: [2, 1], 4: [1, 2], 5: [1], 6: null }, filter: { 4: ohne4k } };

describe("kombinationen", () => {
  it("eine Sitzung je Kombination aus Bibliotheken und Filter, ohne Person", () => {
    const k = kombinationen(f, [1, 2, 3]);
    expect(k.map((s) => [s.libs, s.filter === ohne4k])).toEqual([
      [[1, 2, 3], false], // Admin und „alle Bibliotheken“
      [[1, 2], false], // 2 und 3 (andere Reihenfolge, gleiche Menge)
      [[1, 2], true], // 4: gleiche Bibliotheken, aber mit Filter
      [[1], false],
    ]);
    expect(k.every((s) => s.plexId === 0 && s.name === "")).toBe(true);
  });
});
