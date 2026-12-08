import { describe, expect, it } from "vitest";
import { nachListen } from "./beliebt";
import type { Beliebt } from "./typen";

const b = (titel: string, personen: number, plays: number, sekunden: number): Beliebt => ({ titel, poster: "", href: "", personen, plays, sekunden });

describe("Gerade beliebt", () => {
  it("sortiert je Liste nach ihrem Wert, Gleichstand nach Personen", () => {
    const l = nachListen([b("A", 5, 57, 59000), b("B", 1, 75, 168000), b("C", 3, 3, 3000), b("D", 3, 20, 0)]);
    expect(l.personen.map((x) => x.titel)).toEqual(["A", "D", "C", "B"]);
    expect(l.plays.map((x) => x.titel)).toEqual(["B", "A", "D", "C"]);
    expect(l.sekunden.map((x) => x.titel)).toEqual(["B", "A", "C"]);
  });

  it("höchstens sechs je Liste", () => {
    const l = nachListen(Array.from({ length: 9 }, (_, i) => b(`T${i}`, i + 1, i + 1, i + 1)));
    expect([l.personen.length, l.plays.length, l.sekunden.length]).toEqual([6, 6, 6]);
    expect(l.plays[0].titel).toBe("T8");
  });
});
