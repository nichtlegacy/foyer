import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Sperrklinke gegen Instanz-Bezüge: Im Repo steht nur ein generisches Muster (private IPv4-Adressen außerhalb der Beispielbereiche
 * 10.0.0.x und 192.168.1.x). Eigene, nicht zu veröffentlichende Begriffe (alte Domains, Dienste, Server-IDs, interne Dateinamen) stehen
 * in der lokalen, per `.gitignore` ausgeschlossenen Datei `.instanzfrei.local` (eine Regex pro Zeile, `#` beginnt einen Kommentar);
 * der Test lädt sie zusätzlich, wenn sie existiert. Bezüge gehören in die Konfiguration, nicht in Code, Texte oder Doku.
 */
const LOKAL = ".instanzfrei.local";
const MUSTER: RegExp[] = [/\b(?:10\.(?!0\.0\.\d)\d+\.\d+\.\d+|192\.168\.(?!1\.\d)\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)\b/];
if (existsSync(LOKAL)) {
  for (const zeile of readFileSync(LOKAL, "utf8").split("\n")) if (zeile.trim() && !zeile.startsWith("#")) MUSTER.push(new RegExp(zeile.trim(), "i"));
}
const trifft = (f: string) => {
  const text = readFileSync(f, "utf8");
  return MUSTER.some((m) => m.test(text));
};

const dateien = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !/\.(webp|png|ico|jpg|svg|woff2)$|package-lock\.json$/.test(f) && f !== "src/instanzfrei.test.ts");

describe("instanzfrei", () => {
  it("keine Instanz-Bezüge in Code, Texten und Doku", () => {
    expect(dateien.filter(trifft)).toEqual([]);
  });
  it("das generische Muster erkennt private Adressen und lässt die Beispielbereiche zu", () => {
    const [ip] = MUSTER;
    for (const ok of ["192.168.1.10", "10.0.0.5", "8.8.8.8", "172.32.0.1"]) expect(ip.test(ok), ok).toBe(false);
    for (const treffer of ["192.168.2.10", "10.1.2.3", "172.16.0.1", "172.31.255.1"]) expect(ip.test(treffer), treffer).toBe(true);
  });
});
