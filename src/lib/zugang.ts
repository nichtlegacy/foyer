import { hatMerkmal, type Merkmal, type Zugang } from "./bibliotheken";

/**
 * Sichtbarkeit nach Bibliothek: ohne Sitzung gibt es nur Allgemeines, mit Sitzung nur,
 * was zu den eigenen Bibliotheken passt. Reine Logik, die Bausteine dazu stehen in src/components/zugang.tsx.
 * Kriterium sind Merkmale und „Standard“ aus foyer.yaml, nie Plex-IDs.
 */
export interface Bedingung {
  /** Eine der Merkmale genügt */
  merkmal?: Merkmal | readonly Merkmal[];
  /** Mindestens eine Standard-Bibliothek */
  standard?: boolean;
}

/** Passt die Person zur Bedingung? Ohne Angaben nie; `zugang` undefined heißt: nicht angemeldet. */
export function passt(zugang: Zugang | undefined, b: Bedingung): boolean {
  if (!zugang) return false;
  return (b.merkmal !== undefined && hatMerkmal(zugang, b.merkmal)) || (!!b.standard && zugang.standard);
}
