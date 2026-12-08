import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Das Image setzt diese Variablen vor; ein leerer Wert aus `env_file` würde sie überschreiben (foyer.yaml, Bild-Cache, Datenbank). */
const IMAGE_VORGABEN = ["FOYER_CONFIG", "FOYER_CACHE_DIR", "FOYER_CACHE_MAX_MB", "FOYER_DB_PATH"];

describe(".env.example", () => {
  it("setzt keine vom Image vorbelegte Variable aktiv (leer)", () => {
    const aktiv = readFileSync(".env.example", "utf8")
      .split("\n")
      .filter((z) => /^[A-Z_]+=/.test(z))
      .map((z) => z.split("=")[0]);
    expect(aktiv.filter((n) => IMAGE_VORGABEN.includes(n))).toEqual([]);
  });
});
