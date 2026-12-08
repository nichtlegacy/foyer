import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES } from "@/i18n/locales";
import type { DienstName } from "@/lib/dienste";
import { GERAETE } from "@/lib/geraete";
import { HILFE } from "./hilfe";

/** Prüft den Inhaltsvertrag (docs/content.md): Dateien da, Bilder da, Schritt-IDs eindeutig, keine verbotenen Muster. */
const root = process.cwd();
const mdx = (locale: string, dir: string) => readdirSync(join(root, "src/content", locale, dir)).filter((f) => f.endsWith(".mdx"));
const read = (locale: string, dir: string, f: string) => readFileSync(join(root, "src/content", locale, dir, f), "utf8");

/** Der Text ohne die Blöcke, die es nur mit diesem optionalen Dienst gibt */
const ohneDienst = (text: string, dienst: DienstName) => text.replace(new RegExp(`<MitDienst dienst="${dienst}">[\\s\\S]*?</MitDienst>`, "g"), "");

function pruefe(text: string, datei: string, dienst?: DienstName) {
  for (const m of text.matchAll(/src="(\/[^"]+)"/g)) expect(existsSync(join(root, "public", m[1])), `${datei}: Bild fehlt ${m[1]}`).toBe(true);
  for (const m of text.matchAll(/<Bild\b[^>]*>/g)) expect(m[0], `${datei}: Bild ohne alt`).toMatch(/alt="[^"]{8,}"/);
  const ids = [...text.matchAll(/<Schritt\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(ids).size, `${datei}: doppelte Schritt-ID`).toBe(ids.length);
  expect(text, `${datei}: Gedankenstrich als Satzzeichen`).not.toMatch(/ [–—] /);
  expect(text, `${datei}: Ausrufezeichen`).not.toMatch(/[a-zäöüß]!(\s|$)/i);
  expect(text, `${datei}: Bild von einem fremden Server`).not.toMatch(/src="https?:/);
  expect(ohneDienst(text, "kuma"), `${datei}: Verweis auf den Status ohne <MitDienst dienst="kuma">`).not.toContain("#status");
  if (dienst !== "seerr") expect(ohneDienst(text, "seerr"), `${datei}: Seerr ohne <MitDienst dienst="seerr"> oder dienst: "seerr"`).not.toMatch(/seerr/i);
}

describe.each(LOCALES)("Anleitungen (%s)", (locale) => {
  it("jede Datei gehört zu einem Gerät", () => {
    const slugs = GERAETE.map((g) => g.slug);
    for (const f of mdx(locale, "anleitungen")) expect(slugs, f).toContain(f.replace(/\.mdx$/, ""));
  });
  for (const f of mdx(locale, "anleitungen")) it(f, () => pruefe(read(locale, "anleitungen", f), f));
});

describe.each(LOCALES)("Hilfe (%s)", (locale) => {
  it("jede Seite im Verzeichnis hat eine Datei und umgekehrt", () => {
    const files = mdx(locale, "hilfe").map((f) => f.replace(/\.mdx$/, "")).sort();
    expect(files).toEqual(HILFE.map((h) => h.slug).sort());
  });
  for (const f of mdx(locale, "hilfe")) it(f, () => pruefe(read(locale, "hilfe", f), f, HILFE.find((h) => `${h.slug}.mdx` === f)?.dienst));
});

describe("Hilfe-Struktur", () => {
  it("verwandte Seiten (siehe) gibt es", () => {
    for (const h of HILFE) for (const s of h.siehe ?? []) expect(HILFE.map((x) => x.slug), `${h.slug} → ${s}`).toContain(s);
  });
  it("Slugs sind eindeutig", () => expect(new Set(HILFE.map((h) => h.slug)).size).toBe(HILFE.length));
});
