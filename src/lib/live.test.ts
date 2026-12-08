import { describe, expect, it } from "vitest";
import { liveNachAntwort } from "./live";

describe("Gerade läuft: Stand nach dem Nachladen", () => {
  const liste = { streams: [{ titel: "Film" }], stand: 5 };
  it("eine gelieferte Liste gilt", () => {
    expect(liveNachAntwort(liste, 9)).toBe(liste);
    expect(liveNachAntwort({ streams: [], stand: 5 }, 9)).toEqual({ streams: [], stand: 5 });
  });
  it("null (Quelle nicht auswertbar), Fehlerantwort oder gar keine Antwort: leer statt des alten Stands", () => {
    for (const a of [null, undefined, { fehler: "nicht angemeldet" }, "kaputt", { streams: "nein", stand: 1 }]) expect(liveNachAntwort(a, 9)).toEqual({ streams: [], stand: 9 });
  });
});
