import { describe, expect, it } from "vitest";
import { BEREICHE, HILFE, hilfe, hilfeSeiten, verwandte } from "@/content/hilfe";
import { DE } from "@/i18n/test-sprache";
import { ALLE_DIENSTE, ermittleDienste, type Dienste } from "./dienste";
import { hilfeIndex } from "./hilfe";
import { ablauf, ansichtImAblauf, istSchritt, stufe, stufenAnzahl, stufenNamen } from "./onboarding";
import { bekanntesZeichen, gesamtLage } from "./status";
import { grundIndex } from "./suchindex";

/** Alle vier Kombinationen von Seerr und Kuma */
const KOMBIS: [string, Dienste][] = [
  ["Seerr und Kuma", { seerr: true, kuma: true }],
  ["nur Seerr", { seerr: true, kuma: false }],
  ["nur Kuma", { seerr: false, kuma: true }],
  ["weder Seerr noch Kuma", { seerr: false, kuma: false }],
];
const SEERR_SEITEN = ["seerr-wuenschen", "seerr-laedt-nicht", "wunsch-status", "wunsch-kommt-nicht-an"];

describe("Verfügbarkeit der optionalen Dienste", () => {
  const seerr = { SEERR_URL: "https://s", SEERR_KEY: "k" };
  const kuma = { KUMA_URL: "https://k", KUMA_SLUG: "x" };
  it.each([
    ["alles", { ...seerr, ...kuma }, 2, { seerr: true, kuma: true }],
    ["nur Seerr", seerr, 0, { seerr: true, kuma: false }],
    ["nur Kuma", kuma, 1, { seerr: false, kuma: true }],
    ["nichts", {}, 0, { seerr: false, kuma: false }],
    ["Kuma ohne Dienste in foyer.yaml", kuma, 0, { seerr: false, kuma: false }],
    ["nur eine Hälfte des Paars", { SEERR_URL: "https://s", KUMA_SLUG: "x" }, 3, { seerr: false, kuma: false }],
    ["ohne Umgebung (Fixtures, Build)", undefined, 3, { seerr: false, kuma: false }],
  ])("%s", (_, env, dienste, erwartet) => expect(ermittleDienste(env, dienste)).toEqual(erwartet));
});

describe.each(KOMBIS)("Hilfe und Suche mit %s", (_, d) => {
  const seiten = hilfeSeiten("de", d).map((h) => h.slug);

  it("Seerr-Seiten nur mit Seerr: Verzeichnis, Weiterlesen, Übersicht, Suche", () => {
    for (const slug of SEERR_SEITEN) expect(seiten.includes(slug), slug).toBe(d.seerr);
    for (const h of hilfe("de")) for (const w of verwandte(h, "de", d)) expect(seiten, `${h.slug} → ${w.slug}`).toContain(w.slug);
    const treffer = hilfeIndex(DE, undefined, d).map((t) => t.href.replace("/hilfe/", ""));
    expect(treffer.sort()).toEqual([...seiten].sort());
    expect(grundIndex(DE, undefined, d).some((t) => t.s === "Seerr")).toBe(d.seerr);
  });

  it("alle übrigen Seiten bleiben, mit Seerr gibt es alle", () => {
    expect(seiten).toHaveLength(d.seerr ? HILFE.length : HILFE.length - SEERR_SEITEN.length);
    expect(Object.keys(BEREICHE)).not.toContain("hoerbuecher");
  });

  it("Onboarding: Wünsche nur mit Seerr, die Zählung geht ohne Lücke auf", () => {
    const lauf = ablauf(["lg"], d.seerr);
    expect(lauf.includes("wuensche")).toBe(d.seerr);
    expect(stufenAnzahl(d.seerr)).toBe(d.seerr ? 9 : 8);
    expect(stufenNamen(DE.t, d.seerr).includes("Wünsche")).toBe(d.seerr);
    // jede Ansicht des Ablaufs hat eine Stufe, die Stufen laufen ohne Sprung bis zur Anzahl und „Fertig“ ist die letzte
    const stufen = [...new Set(lauf.map((a) => stufe(a, d.seerr)))];
    expect(stufen).toEqual(Array.from({ length: stufenAnzahl(d.seerr) }, (_, i) => i + 1));
    expect(stufe("fertig", d.seerr)).toBe(stufenAnzahl(d.seerr));
  });
});

describe("Onboarding ohne Seerr", () => {
  it("die Namen der Stufen ohne „Wünsche“ stimmen mit den Stufen überein", () => {
    const namen = stufenNamen(DE.t, false);
    expect(namen).toEqual(stufenNamen(DE.t).filter((n) => n !== "Wünsche"));
    expect(namen[stufe("guide", false) - 1]).toBe("Der Guide");
    expect(namen[stufe("fertig", false) - 1]).toBe("Fertig");
    expect(namen[stufe("sammlungen", false) - 1]).toBe("Sammlungen");
  });
  it("mit Seerr bleibt alles wie vorher", () => {
    expect(stufenAnzahl()).toBe(9);
    expect(stufe("wuensche")).toBe(7);
    expect(stufe("fertig")).toBe(9);
    expect(ablauf([])).toContain("wuensche");
  });
  it("gespeicherter Fortschritt „wuensche“ bleibt gültig und führt ohne Seerr zum nächsten Schritt, nicht zum Anfang", () => {
    expect(istSchritt("wuensche")).toBe(true);
    const lauf = ablauf(["lg"], false);
    expect(ansichtImAblauf("wuensche", lauf, true)).toBe("guide");
    expect(ansichtImAblauf("sammlungen", lauf, true)).toBe("sammlungen");
    expect(ansichtImAblauf("guide", lauf, true)).toBe("guide");
    expect(ansichtImAblauf("fertig", lauf, true)).toBe("fertig");
    // unverändert: eine Geräteansicht, die nicht mehr gewählt ist, führt zur Geräteauswahl; Unbekanntes zum Anfang
    expect(ansichtImAblauf("geraet:samsung", lauf, true)).toBe("geraete");
    expect(ansichtImAblauf("irgendwas", lauf, false)).toBe("willkommen");
  });
  it("mit Seerr bleibt „wuensche“ im Ablauf", () => expect(ansichtImAblauf("wuensche", ablauf([], true), true)).toBe("wuensche"));
});

describe("Hilfeseiten, die einen Dienst voraussetzen", () => {
  it("genau die vier Seerr-Seiten sind markiert", () => {
    expect(HILFE.filter((h) => h.dienst).map((h) => [h.slug, h.dienst]).sort()).toEqual(SEERR_SEITEN.map((s) => [s, "seerr"]).sort());
  });
  it("kein Standardaufruf lässt etwas weg (ohne Angabe gelten alle Dienste)", () => {
    expect(hilfeSeiten("de")).toHaveLength(HILFE.length);
    expect(hilfeSeiten("de", ALLE_DIENSTE)).toHaveLength(HILFE.length);
  });
  it("keine Hörbuch-Seiten mehr im Verzeichnis", () => {
    expect(JSON.stringify(hilfe("de"))).not.toMatch(/hörbuch|buecher-/i);
  });
});

describe("Status", () => {
  it("Gesamtlage: nie „läuft“ ohne Messung", () => {
    expect(gesamtLage([{ name: "A", aktuell: "up" }, { name: "B", aktuell: "up" }], DE.t)).toMatchObject({ art: "up", satz: "Alle Dienste laufen" });
    expect(gesamtLage([{ name: "A", aktuell: "up" }, { name: "B", aktuell: "down" }], DE.t)).toEqual({ art: "down", satz: "Störung bei B" });
    expect(gesamtLage([{ name: "A", aktuell: "up" }, { name: "B", aktuell: "unbekannt" }], DE.t).art).toBe("unklar");
    expect(gesamtLage([{ name: "A", aktuell: "unbekannt" }, { name: "B", aktuell: "down" }], DE.t).art).toBe("down");
  });
  it("mitgelieferte Zeichen: plex, seerr, tautulli; alles andere neutral", () => {
    for (const z of ["plex", "seerr", "tautulli"]) expect(bekanntesZeichen(z)).toBe(true);
    for (const z of [undefined, "", "unbekannt", "../x"]) expect(bekanntesZeichen(z)).toBe(false);
  });
});
