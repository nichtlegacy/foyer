import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HILFE, hilfe } from "@/content/hilfe";
import { geraete } from "@/content/geraete";
import { inhalte } from "@/content";
import { ALLE_DIENSTE } from "@/lib/dienste";
import { GERAETE } from "@/lib/geraete";
import { hilfeIndex } from "@/lib/hilfe";
import { grundIndex } from "@/lib/suchindex";
import { de } from "./de";
import { erzeuge, LOCALES, STANDARD_LOCALE, WOERTERBUECHER } from "./index";

/**
 * Paritätsprüfung (docs/translations.md): jede Sprache hat dieselben Schlüssel wie `de`, dieselben Inhalte und dieselben Suchtreffer.
 * Mit nur Deutsch prüft sie trotzdem etwas: Import-Map, Dateien im Verzeichnis und Struktur müssen übereinstimmen.
 */
const root = process.cwd();
const dateien = (locale: string, dir: string) => readdirSync(join(root, "src/content", locale, dir)).filter((f) => f.endsWith(".mdx")).map((f) => f.replace(/\.mdx$/, "")).sort();

/** Schlüsselpfade eines Wörterbuchs; Funktionen und Texte zählen als Blatt, mit ihrer Art (Text oder Funktion) */
function pfade(o: unknown, vor = ""): string[] {
  if (o && typeof o === "object" && !Array.isArray(o)) return Object.entries(o).flatMap(([k, v]) => pfade(v, `${vor}.${k}`));
  return [`${vor}:${Array.isArray(o) ? "liste" : typeof o}`];
}

describe("Sprachen sind vollständig eingetragen", () => {
  it("Standardsprache, Wörterbuch und Inhalte gibt es für jede Locale", () => {
    expect(LOCALES).toContain(STANDARD_LOCALE);
    expect(Object.keys(WOERTERBUECHER).sort()).toEqual([...LOCALES].sort());
    for (const l of LOCALES) expect(inhalte(l), l).toBeDefined();
    expect(WOERTERBUECHER.de).toBe(de);
  });
  it("jede Sprache nennt ihr Intl-Gebiet und ihr Bild für Vorschauen", () => {
    for (const l of LOCALES) {
      const { t } = erzeuge(l);
      expect(() => new Intl.NumberFormat(t.meta.intl), l).not.toThrow();
      expect(t.meta.og, l).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
    }
  });
});

describe.each(LOCALES)("Wörterbuch %s hat dieselben Schlüssel wie de", (l) => {
  it("Schlüssel und Art der Werte", () => expect(pfade(WOERTERBUECHER[l]).sort()).toEqual(pfade(de).sort()));
});

describe.each(LOCALES)("Inhalte %s: Import-Map, Dateien und Struktur", (l) => {
  const i = inhalte(l);
  it("Anleitungen: die Map kennt genau die Dateien im Verzeichnis, alle gehören zu einem Gerät", () => {
    expect(Object.keys(i.anleitungen).sort()).toEqual(dateien(l, "anleitungen"));
    for (const slug of Object.keys(i.anleitungen)) expect(GERAETE.map((g) => g.slug), slug).toContain(slug);
  });
  it("Hilfe: Map, Dateien, Texte und Struktur nennen dieselben Seiten", () => {
    const slugs = HILFE.map((h) => h.slug).sort();
    expect(Object.keys(i.hilfeSeiten).sort()).toEqual(slugs);
    expect(dateien(l, "hilfe")).toEqual(slugs);
    expect(Object.keys(i.hilfe).sort()).toEqual(slugs);
  });
  it("Geräte: jeder Eintrag der Struktur hat Texte", () => {
    expect(Object.keys(i.geraete).sort()).toEqual(GERAETE.map((g) => g.slug).sort());
  });
  it("Verzeichnis und Index liegen neben den MDX-Dateien", () => {
    for (const f of ["index.ts", "geraete.ts", "hilfe.ts"]) expect(existsSync(join(root, "src/content", l, f)), f).toBe(true);
  });
});

describe.each(LOCALES)("Hilfe und Suche %s stimmen mit de überein", (l) => {
  it("Metadaten: Symptome, Schritte und Suchwörter nur für Angemeldete", () => {
    const form = (s: string) => hilfe(s as typeof l).map((h) => [h.slug, !!h.symptom, h.symptom?.schritte.length ?? 0, !!h.extra?.k, !!h.k]);
    expect(form(l)).toEqual(form("de"));
  });
  it("Geräte: dieselben Suchwörter-Felder", () => {
    const form = (s: string) => geraete(s as typeof l).map((g) => [g.slug, !!g.titel, !!g.such]);
    expect(form(l)).toEqual(form("de"));
  });
  it("Suchindex: dieselben Einträge in derselben Reihenfolge, mit und ohne Seerr", () => {
    const hrefs = (s: string, d = ALLE_DIENSTE) => [...grundIndex(erzeuge(s as typeof l), undefined, d), ...hilfeIndex(erzeuge(s as typeof l), undefined, d)].map((t) => t.href);
    expect(hrefs(l)).toEqual(hrefs("de"));
    expect(hrefs(l, { seerr: false, kuma: false })).toEqual(hrefs("de", { seerr: false, kuma: false }));
  });
});
