import { describe, expect, it } from "vitest";
import { hilfe } from "@/content/hilfe";
import { DE } from "@/i18n/test-sprache";
import { hilfeIndex } from "./hilfe";
import { grundIndex } from "./suchindex";
import { fuehreZusammen, zugangVon, type BibliothekYaml, type Sektion } from "./bibliotheken";

/** Ein Beispielserver: Standard-Bibliotheken plus Sonderbibliotheken mit Merkmalen (Zuordnung über den Plex-Titel) */
const plex: Sektion[] = [
  { id: 1, name: "Filme", typ: "movie" },
  { id: 2, name: "Serien", typ: "show" },
  { id: 5, name: "Filme - 4K", typ: "movie" },
  { id: 11, name: "Filme - Archiv", typ: "movie" },
  { id: 16, name: "Anime - Archiv", typ: "show" },
  { id: 7, name: "Konzerte", typ: "movie" },
];
const y = (name: string, o: Partial<BibliothekYaml>): BibliothekYaml => ({ name, standard: false, merkmale: [], ausblenden: false, ...o });
const yaml = [y("Filme", { standard: true }), y("Serien", { standard: true }), y("Filme - 4K", { merkmale: ["4k"] }), y("Filme - Archiv", { merkmale: ["experimentell"] }), y("Anime - Archiv", { merkmale: ["anime", "experimentell"] }), y("Konzerte", { ausblenden: true })];
const { liste } = fuehreZusammen(plex, yaml);
const zugang = (libs: number[]) => zugangVon(liste, libs);

const GEHEIM = /experimentell|filme - 4k|anime|heimvideos|konzerte|dokumentationen|archiv|remux/i;

describe("Suchindex und Verzeichnis nennen keine Bibliothek ausgeloggt", () => {
  it("Titel, Kurztext, Schlüsselwörter und Symptome der Hilfe", () => {
    for (const h of hilfe("de")) {
      const sichtbar = [h.titel, h.kurz, h.k, h.symptom?.name, h.symptom?.ursache, ...(h.symptom?.schritte ?? [])].join(" ");
      expect(sichtbar, h.slug).not.toMatch(GEHEIM);
    }
  });
  it("Hilfe-Index ausgeloggt und mit Freigabe 1 und 2", () => {
    for (const z of [undefined, zugang([1, 2])]) expect(JSON.stringify(hilfeIndex(DE, z))).not.toMatch(GEHEIM);
  });
  it("Hilfe-Index mit passender Bibliothek findet die Suchwörter", () => {
    const k = (libs: number[], slug = "film-startet-nicht") => hilfeIndex(DE, zugang(libs)).find((t) => t.href === `/hilfe/${slug}`)!.k;
    expect(k([11])).toMatch(/experimentell/);
    expect(k([16])).toMatch(/experimentell/);
    expect(k([16], "sprache-tonspur")).toMatch(/anime/);
    expect(k([11], "sprache-tonspur")).not.toMatch(/anime/);
    expect(k([1, 2])).not.toMatch(/experimentell/);
    expect(k([7])).not.toMatch(/experimentell/); // ausgeblendet zählt nie
  });
  it("Hilfe-Index: Namen und Merkmale der eigenen Bibliotheken nur bei `namen`", () => {
    const k = (libs: number[], slug: string) => hilfeIndex(DE, zugang(libs)).find((t) => t.href === `/hilfe/${slug}`)!.k;
    expect(k([1, 5], "welche-bibliothek")).toMatch(/filme - 4k.*4k/);
    expect(k([1, 2], "welche-bibliothek")).not.toMatch(/4k/);
    expect(k([1, 5], "4k-hdr")).toMatch(/remux/);
    expect(k([1, 2], "4k-hdr")).not.toMatch(/remux/);
  });
  it("Grundindex", () => {
    expect(JSON.stringify(grundIndex(DE))).not.toMatch(GEHEIM);
    expect(JSON.stringify(grundIndex(DE, zugang([1, 2])))).not.toMatch(GEHEIM);
    expect(JSON.stringify(grundIndex(DE, zugang([11])))).toMatch(/archiv/);
    expect(JSON.stringify(grundIndex(DE, zugang([7])))).not.toMatch(/konzerte/); // ausgeblendet
  });
});
