import "server-only";
import { randomBytes } from "node:crypto";
import type { anmelden } from "./plex";

type Anmeldung = Exclude<Awaited<ReturnType<typeof anmelden>>, "kein-zugang">;
type Ruecksprung = { id: number; code: string; bis: number; anmeldung?: Anmeldung };

/**
 * Schlüssel `w` in der Rücksprungadresse von Plex (/login/fertig?w=…): verweist auf die PIN, damit die Anmeldung auch in einem
 * anderen Browser endet als dem, der sie begonnen hat (In-App-Browser von WhatsApp & Co., die Plex-App fängt den Link ab).
 * Der PIN-Code selbst steht nie in unserer Adresse. Der zufällige Schlüssel gilt 5 Minuten und ist einmal einlösbar.
 */
// ponytail: im Speicher des einen Containers; ein Neustart vergisst offene Rücksprünge (dann „abgelaufen“, neu anmelden)
const global = globalThis as { __foyerRueckspruenge?: Map<string, Ruecksprung> };
const offen = (global.__foyerRueckspruenge ??= new Map());
const HOECHSTENS = 5000;
const TTL_MS = 5 * 60_000;

export const SCHLUESSEL = /^[A-Za-z0-9_-]{24}$/;

export function merken(id: number, code: string): string {
  const jetzt = Date.now();
  for (const [k, v] of offen) if (v.bis <= jetzt || offen.size >= HOECHSTENS) offen.delete(k);
  const w = randomBytes(18).toString("base64url");
  offen.set(w, { id, code, bis: jetzt + TTL_MS });
  return w;
}

export function holen(w: string | null | undefined): Ruecksprung | null {
  if (!w) return null;
  const e = offen.get(w);
  if (!e) return null;
  if (e.bis <= Date.now()) {
    offen.delete(w);
    return null;
  }
  return e;
}

/** Lesen und löschen ohne asynchrone Unterbrechung. Unbestätigte PINs bleiben für die nächste Abfrage offen. */
export function verbrauchen(w: string | null | undefined, eintrag: Ruecksprung): boolean {
  return !!w && holen(w) === eintrag && offen.delete(w);
}
