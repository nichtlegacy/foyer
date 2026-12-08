import type { Slide } from "./typen";

/**
 * Auswahl und Reihenfolge des Karussells, rein und getestet.
 * Quelle: die Bibliotheken mit `karussell` (Standard: alle Film- und Serienbibliotheken, src/lib/bibliotheken.ts), alles aus den letzten 30 Tagen.
 */
export const ZEITRAUM_TAGE = 30;
/** Weniger als MIN in 30 Tagen: mit den nächstälteren bis 90 Tage auffüllen. Mehr als MAX: die neuesten. */
export const MIN = 20;
export const MAX = 60;
export const AUFFUELLEN_TAGE = 90;

/** Fisher-Yates, Kopie */
export function mische<T>(liste: T[], zufall: () => number = Math.random): T[] {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Aus allen Kandidaten (höchstens 90 Tage alt): die der letzten 30 Tage, mindestens MIN, höchstens MAX, neueste zuerst */
export function auswahl<T extends { addedAt: number }>(alle: T[], jetztSek: number): T[] {
  const sortiert = [...alle].sort((a, b) => b.addedAt - a.addedAt);
  const grenze = jetztSek - ZEITRAUM_TAGE * 86400;
  const imZeitraum = sortiert.filter((x) => x.addedAt >= grenze).length;
  return sortiert.slice(0, Math.min(MAX, Math.max(MIN, imZeitraum)));
}

/**
 * Reihenfolge je Seitenaufruf:
 * 1. Zuerst ein Titel aus den 10 frischesten, die zuletzt nicht gezeigt wurden.
 * 2. Danach die übrigen ungesehenen gemischt, Filme und Serien im Wechsel.
 * 3. Zuletzt gezeigte (Cookie, älteste zuerst) ans Ende, in ihrer Reihenfolge.
 */
export function reihenfolge(slides: Slide[], gesehen: string[], zufall: () => number = Math.random): Slide[] {
  const rang = new Map(gesehen.map((k, i) => [k, i]));
  const neu = slides.filter((s) => !rang.has(s.ratingKey));
  const alt = slides.filter((s) => rang.has(s.ratingKey)).sort((a, b) => rang.get(a.ratingKey)! - rang.get(b.ratingKey)!);
  if (!neu.length) return alt;
  const frisch = [...neu].sort((a, b) => (b.hinzugefuegt ?? 0) - (a.hinzugefuegt ?? 0)).slice(0, 10);
  const erster = frisch[Math.floor(zufall() * frisch.length)];
  const rest = mische(neu.filter((s) => s !== erster), zufall);
  const filme = rest.filter((s) => s.typ === "movie");
  const serien = rest.filter((s) => s.typ === "show");
  const [a, b] = erster.typ === "movie" ? [serien, filme] : [filme, serien];
  const wechsel: Slide[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) wechsel.push(a[i]);
    if (b[i]) wechsel.push(b[i]);
  }
  return [erster, ...wechsel, ...alt];
}

/** Cookie-Wert „key.key.key“ aus dem Karussell, nur harmlose Schlüssel */
export const gesehenAus = (cookie: string | undefined) => (cookie ?? "").split(".").filter((k) => /^[\w-]{1,24}$/.test(k));
