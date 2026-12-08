import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const getSession = vi.fn();
const freigaben = vi.fn();
vi.mock("./session", () => ({ getSession: () => getSession() }));
vi.mock("./plex", () => ({ freigaben: () => freigaben() }));

const { adminErlaubt, fremderAvatarErlaubt, istAdmin, ownerId, verlangeAdmin } = await import("./admin-zugriff");

const eigentuemer = { plexId: 7, admin: true };
const quelle = (adminId: number) => ({ ok: true, data: { adminId, nutzer: { 21: [1], 22: null } }, stand: "x" });

beforeEach(() => {
  vi.stubEnv("FOYER_DATA", "");
  getSession.mockReset();
  freigaben.mockReset();
  freigaben.mockResolvedValue(quelle(7));
});

describe("adminErlaubt", () => {
  it("lässt nur Admin-Sitzung mit der Owner-ID zu", () => {
    expect(adminErlaubt(eigentuemer, 7)).toBe(true);
  });

  it("lehnt ab: keine Sitzung, kein Admin-Flag, andere ID, fehlende oder ungültige Owner-ID", () => {
    expect(adminErlaubt(null, 7)).toBe(false);
    expect(adminErlaubt(undefined, 7)).toBe(false);
    expect(adminErlaubt({ plexId: 7, admin: false }, 7)).toBe(false);
    expect(adminErlaubt({ plexId: 8, admin: true }, 7)).toBe(false);
    // Admin-Flag ohne Owner-ID (plex.tv antwortet nicht): kein Zugang
    expect(adminErlaubt(eigentuemer, null)).toBe(false);
    expect(adminErlaubt(eigentuemer, undefined)).toBe(false);
    expect(adminErlaubt(eigentuemer, Number.NaN)).toBe(false);
  });
});

describe("verlangeAdmin (404 statt Hinweis)", () => {
  it("liefert dem Owner die Sitzung", async () => {
    getSession.mockResolvedValue(eigentuemer);
    await expect(verlangeAdmin()).resolves.toBe(eigentuemer);
  });

  it("gibt Nicht-Admins 404", async () => {
    getSession.mockResolvedValue({ plexId: 21, admin: false });
    await expect(verlangeAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("gibt Ausgeloggten 404", async () => {
    getSession.mockResolvedValue(null);
    await expect(verlangeAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("gibt dem Admin-Flag ohne passende Owner-ID 404", async () => {
    getSession.mockResolvedValue({ plexId: 21, admin: true });
    await expect(verlangeAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("gibt dem Admin-Flag 404, wenn die Owner-ID unbekannt ist (Freigaben nicht lesbar)", async () => {
    getSession.mockResolvedValue(eigentuemer);
    freigaben.mockResolvedValue({ ok: false, fehler: "plex.tv nicht erreichbar" });
    await expect(verlangeAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
    freigaben.mockRejectedValue(new Error("kaputt"));
    await expect(verlangeAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("Menüeintrag und Owner-ID", () => {
  it("zeigt den Eintrag nur dem Owner", async () => {
    expect(await istAdmin({ plexId: 7, admin: true } as never)).toBe(true);
    expect(await istAdmin({ plexId: 21, admin: false } as never)).toBe(false);
    expect(await istAdmin({ plexId: 21, admin: true } as never)).toBe(false);
    expect(await istAdmin(null)).toBe(false);
  });

  it("nimmt in der Testumgebung die Fixture-Person als Owner", async () => {
    vi.stubEnv("FOYER_DATA", "fixtures");
    expect(await ownerId()).toBe(1);
    expect(freigaben).not.toHaveBeenCalled();
  });
});

describe("fremder Avatar", () => {
  const ids = [21, 22];
  it("nur für den Admin und nur für Personen mit Freigabe", () => {
    expect(fremderAvatarErlaubt(eigentuemer, 7, "21", ids)).toBe(true);
    expect(fremderAvatarErlaubt({ plexId: 21, admin: false }, 7, "22", ids)).toBe(false);
    expect(fremderAvatarErlaubt({ plexId: 21, admin: true }, 7, "22", ids)).toBe(false);
    expect(fremderAvatarErlaubt(eigentuemer, null, "21", ids)).toBe(false);
    expect(fremderAvatarErlaubt(null, 7, "21", ids)).toBe(false);
  });

  it("weist unbekannte und ungültige IDs ab", () => {
    for (const id of ["999", "", "0", "21.5", "-21", "21abc", "0x15", "1e3", " 21"]) expect(fremderAvatarErlaubt(eigentuemer, 7, id, ids), id).toBe(false);
  });
});
