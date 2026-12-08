import { describe, expect, it } from "vitest";
import { bildmasse } from "./bildmasse";

describe("bildmasse", () => {
  it("liest die Maße aus dem WebP-Kopf", () => {
    expect(bildmasse("/anleitungen/android-tv/01-einstellungen.webp")).toEqual({ width: 320, height: 900 });
    expect(bildmasse("/hilfe/seerr-wuenschen/01-anmelden.webp")).toEqual({ width: 760, height: 262 });
  });
  it("gibt null zurück bei fehlender Datei, anderem Format und Pfad aus public heraus", () => {
    expect(bildmasse("/gibt-es-nicht.webp")).toBeNull();
    expect(bildmasse("/marken/plex.svg")).toBeNull();
    expect(bildmasse("/../package.json")).toBeNull();
  });
});
