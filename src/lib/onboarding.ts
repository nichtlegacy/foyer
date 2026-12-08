import { z } from "zod";
import type { Texte } from "@/i18n";
import { GERAETE } from "./geraete";

/**
 * Reine Logik des Onboardings (docs/onboarding.md): Schrittnamen, Reihenfolge, Prüfung von Eingaben.
 * Ein Schlüssel ist eine Ansicht oder ein Schritt in einer Anleitung: "willkommen", "geraete", "geraet:<slug>:<n>", "privatsphaere:<n>", "bibliotheken", "sammlungen", "wuensche", "guide", "fertig".
 */
/** Id des Formulars der Hülle; Knöpfe und Auswahlfelder hängen per form-Attribut daran, der Inhalt (Bilder mit eigenen Knöpfen) liegt außerhalb. */
export const FORM_ID = "onboarding";

export const GERAET_SLUGS: string[] = GERAETE.filter((g) => g.plate).map((g) => g.slug);

export const isGeraetSlug = (s: unknown): s is string => typeof s === "string" && GERAET_SLUGS.includes(s);

/** Nur bekannte Slugs, ohne Doppelte, in der Reihenfolge von GERAETE. Alles andere wird verworfen. */
export const geraeteListe = (v: unknown): string[] => (Array.isArray(v) ? GERAET_SLUGS.filter((s) => v.includes(s)) : []);

const FEST = ["willkommen", "geraete", "bibliotheken", "sammlungen", "wuensche", "guide", "fertig"];

export function istSchritt(s: unknown): s is string {
  if (typeof s !== "string" || s.length > 64) return false;
  if (FEST.includes(s)) return true;
  const g = /^geraet:([a-z0-9-]+):([1-9]\d?)$/.exec(s);
  if (g) return isGeraetSlug(g[1]);
  return /^privatsphaere:[1-9]\d?$/.test(s);
}

export const schrittSchema = z.string().refine(istSchritt, "unbekannter Schritt");

/** Die Stufen in Reihenfolge (Ids); ihre Namen stehen im Wörterbuch (onboarding.stufen) */
export const STUFEN_IDS = ["willkommen", "geraete", "anleitung", "privatsphaere", "bibliotheken", "sammlungen", "wuensche", "guide", "fertig"] as const;

const stufenIds = (seerr: boolean) => STUFEN_IDS.filter((id) => seerr || id !== "wuensche");

/** Namen der Stufen in Reihenfolge; ohne Seerr fehlt „Wünsche“ */
export const stufenNamen = (t: Texte, seerr = true): string[] => stufenIds(seerr).map((id) => t.onboarding.stufen[id]);

/** Anzahl der Stufen (für „Schritt 3 von 9“, ohne Seerr 8) */
export const stufenAnzahl = (seerr = true): number => stufenIds(seerr).length;

/** Stufe 1 bis 9 eines Schlüssels (ohne Seerr 1 bis 8: alles nach den Sammlungen rückt eins nach vorn). */
export function stufe(key: string, seerr = true): number {
  if (key.startsWith("geraet:")) return 3;
  if (key === "privatsphaere" || key.startsWith("privatsphaere:")) return 4;
  const n = { willkommen: 1, geraete: 2, bibliotheken: 5, sammlungen: 6, wuensche: 7, guide: 8, fertig: 9 }[key] ?? 1;
  return !seerr && n > 7 ? n - 1 : n;
}

/** Ansicht und Schritt darin aus einem gespeicherten Schlüssel: "geraet:apple-tv:3" → Ansicht "geraet:apple-tv", Schritt 3. Andere Schlüssel haben Schritt 0. */
export function ansichtVon(key: string): { ansicht: string; teil: number } {
  const m = /^((?:geraet:[a-z0-9-]+)|privatsphaere):(\d+)$/.exec(key);
  return m ? { ansicht: m[1], teil: Number(m[2]) } : { ansicht: key, teil: 0 };
}

/** Ob die Ansicht eine geführte Anleitung mit mehreren Schritten ist (Gerät oder Privatsphäre). */
export const istAnleitung = (ansicht: string): boolean => ansicht.startsWith("geraet:") || ansicht === "privatsphaere";

/** Anleitungs-Slug einer Ansicht ("geraet:lg" → "lg", "privatsphaere" → "privatsphaere"), sonst null. */
export const anleitungSlug = (ansicht: string): string | null => (ansicht.startsWith("geraet:") ? ansicht.slice(7) : ansicht === "privatsphaere" ? ansicht : null);

/**
 * Alle Ansichten in Reihenfolge. Ein Gerät ist eine Ansicht ("geraet:<slug>"), in der man sich clientseitig durch die
 * Schritte der Anleitung klickt; gespeichert wird der Schritt als "geraet:<slug>:<n>".
 */
export function ablauf(geraete: string[], seerr = true): string[] {
  return ["willkommen", "geraete", ...geraeteListe(geraete).map((slug) => `geraet:${slug}`), "privatsphaere", "bibliotheken", "sammlungen", ...(seerr ? ["wuensche"] : []), "guide", "fertig"];
}

/**
 * Gespeicherte Ansicht für den aktuellen Ablauf. Ist sie nicht (mehr) darin, etwa „wuensche“, nachdem Seerr abgeschaltet wurde,
 * geht es mit der nächsten Ansicht des vollen Ablaufs weiter (nie zurück an den Anfang). Eine Geräteansicht ohne Auswahl führt
 * zur Geräteauswahl, alles andere zum Anfang.
 */
export function ansichtImAblauf(gespeichert: string, lauf: readonly string[], hatSchritt: boolean): string {
  if (lauf.includes(gespeichert)) return gespeichert;
  const voll = ablauf([], true);
  const von = voll.indexOf(gespeichert);
  const weiter = von < 0 ? undefined : voll.slice(von + 1).find((a) => lauf.includes(a));
  if (weiter) return weiter;
  return hatSchritt && anleitungSlug(gespeichert) ? "geraete" : "willkommen";
}

/** Erste Ansicht nach der Geräteauswahl (braucht keine Anleitungen). */
export const ersterNachWahl = (geraete: string[]): string | null => {
  const [erstes] = geraeteListe(geraete);
  return erstes ? `geraet:${erstes}:1` : null;
};

/** Zielpfad nach dem Login nur für Pfade innerhalb des Guides, sonst null (kein offener Redirect). */
export const sichererPfad = (next: unknown): string | null => (typeof next === "string" && /^\/(?![/\\])[^\s]*$/.test(next) ? next : null);
