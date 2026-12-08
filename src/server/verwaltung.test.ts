import { describe, expect, it, vi } from "vitest";
import { DE } from "@/i18n/test-sprache";

vi.mock("server-only", () => ({}));
const { plattformSumme } = await import("./verwaltung");

describe("Verwaltung: Plattformen", () => {
  it("fasst nach Gerätemarke zusammen, mit Zeit, meistgenutzt zuerst", () => {
    const r = plattformSumme([
      { plattform: "Chrome", dauer: 600 },
      { plattform: "tvOS", produkt: "Plex for Apple TV", dauer: 3600 },
      { plattform: "Chrome", dauer: 1200 },
      { plattform: "Roku" },
    ], DE);
    expect(r).toEqual([
      { name: "Chrome", marke: "chrome", plays: 2, sekunden: 1800 },
      { name: "Anderes Gerät", marke: "unbekannt", plays: 1, sekunden: 0 },
      { name: "Apple TV", marke: "appletv", plays: 1, sekunden: 3600 },
    ]);
  });
});
