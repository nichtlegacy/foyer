"use server";

import { refresh } from "next/cache";
import type { Abschnitt, Ergebnis, Werte } from "@/lib/einstellungen";
import { setzeEinstellungZurueck, speichereEinstellung } from "@/server/einstellungen";

/**
 * Schreibende Aktionen der Einstellungsseite. Die ganze Kette (Sitzung und frischer Owner-Nachweis, Origin, Schalter,
 * Limit, Prüfung, Vergleich der Revision in einer Transaktion) steht in src/server/einstellungen.ts; hier kommt nur
 * `refresh()` dazu. Nie `notFound()`: ein Fehler ist ein Ergebnis `{ ok: false, grund }` (docs/security-design.md).
 */
export async function speichere<A extends Abschnitt>(abschnitt: A, rev: number, wert: Werte[A]): Promise<Ergebnis> {
  const r = await speichereEinstellung(abschnitt, rev, wert);
  if (r.ok) refresh();
  return r;
}

export async function setzeZurueck(abschnitt: Abschnitt, rev: number): Promise<Ergebnis> {
  const r = await setzeEinstellungZurueck(abschnitt, rev);
  if (r.ok) refresh();
  return r;
}
