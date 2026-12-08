import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Zugang } from "@/lib/bibliotheken";

let session: object | null = null;
let eigene: Zugang | undefined;
vi.mock("@/server/session", () => ({ getSession: async () => session }));
vi.mock("@/server/bibliotheken", () => ({ zugang: async () => eigene }));
let verfuegbar = { seerr: true, kuma: true };
vi.mock("@/server/dienste", () => ({ dienste: () => verfuegbar }));
const { MitBibliothek, MitDienst } = await import("./zugang");

const zeigt = async (bedingung: Parameters<typeof MitBibliothek>[0]) => (await MitBibliothek(bedingung)) !== null;
const z = (merkmale: Zugang["merkmale"], standard = false): Zugang => ({ merkmale, standard, namen: [] });

beforeEach(() => {
  session = { libs: [] };
  eigene = undefined;
});

describe("MitBibliothek", () => {
  it("ausgeloggt nie, auch nicht mit Merkmal oder standard", async () => {
    session = null;
    expect(await zeigt({ merkmal: "4k", children: "x" })).toBe(false);
    expect(await zeigt({ standard: true, children: "x" })).toBe(false);
  });
  it("merkmal: eines genügt", async () => {
    eigene = z(["4k"]);
    expect(await zeigt({ merkmal: "4k", children: "x" })).toBe(true);
    expect(await zeigt({ merkmal: ["anime", "4k"], children: "x" })).toBe(true);
    expect(await zeigt({ merkmal: "anime", children: "x" })).toBe(false);
  });
  it("standard: nur mit Standard-Bibliothek", async () => {
    eigene = z([], true);
    expect(await zeigt({ standard: true, children: "x" })).toBe(true);
    eigene = z(["4k"]);
    expect(await zeigt({ standard: true, children: "x" })).toBe(false);
  });
  it("ohne Bedingung nie", async () => {
    eigene = z(["4k"], true);
    expect(await zeigt({ children: "x" })).toBe(false);
  });
});

describe("MitDienst", () => {
  it.each([
    [{ seerr: true, kuma: true }, true, true],
    [{ seerr: true, kuma: false }, true, false],
    [{ seerr: false, kuma: true }, false, true],
    [{ seerr: false, kuma: false }, false, false],
  ])("%o: seerr %s, kuma %s", (d, seerr, kuma) => {
    verfuegbar = d;
    expect(MitDienst({ dienst: "seerr", children: "x" }) !== null).toBe(seerr);
    expect(MitDienst({ dienst: "kuma", children: "x" }) !== null).toBe(kuma);
  });
});
