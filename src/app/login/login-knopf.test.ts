import { afterEach, expect, it, vi } from "vitest";
import { HIER, merker, merkerDa } from "./login-knopf";

afterEach(() => vi.unstubAllGlobals());

it("der Login-Merker lässt sich setzen und löschen", () => {
  const daten = new Map<string, string>([["anderer", "Wert"]]);
  vi.stubGlobal("sessionStorage", {
    setItem: (key: string, value: string) => daten.set(key, value),
    getItem: (key: string) => daten.get(key),
    removeItem: (key: string) => daten.delete(key),
  });
  merker("1");
  expect(daten.get(HIER)).toBe("1");
  expect(merkerDa()).toBe(true);
  merker(null);
  expect(merkerDa()).toBe(false);
  expect([...daten]).toEqual([["anderer", "Wert"]]);
});
