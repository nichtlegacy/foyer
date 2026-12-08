/**
 * Reine Logik der Formular-Bausteine (src/components/formular/): Reihenfolge ändern, Auswahl filtern und umschalten.
 * Ohne React, damit sie sich testen lässt.
 */

/** Verschiebt den Eintrag an `von` an die Stelle `nach` (beides begrenzt auf die Liste); die Eingabe bleibt unverändert */
export function verschiebe<T>(liste: readonly T[], von: number, nach: number): T[] {
  const kopie = [...liste];
  if (von < 0 || von >= kopie.length) return kopie;
  const ziel = Math.min(Math.max(nach, 0), kopie.length - 1);
  const [x] = kopie.splice(von, 1);
  kopie.splice(ziel, 0, x);
  return kopie;
}

/** Zeile, in der die Mitte der gezogenen Zeile liegt (`y`); `enden` sind die Unterkanten aller Zeilen in Listenreihenfolge, vor dem Ziehen gemessen */
export function zielIndex(enden: readonly number[], y: number): number {
  let i = 0;
  while (i < enden.length - 1 && y > enden[i]) i++;
  return i;
}

/** Suchtext vergleichbar machen: klein, ohne Akzente (é → e), ä/ö/ü wie a/o/u, ß wie ss */
export const normalisiere = (s: string) =>
  s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

export type Zustand = "sichtbar" | "oben" | "ausgeblendet";

export interface Auswahl {
  ausblenden: readonly string[];
  /** Angepinnt, in Reihenfolge */
  oben: readonly string[];
}

/** Steht ein Titel in beiden Listen (von Hand in foyer.yaml), gilt er als ausgeblendet, wie auf der Website */
export const zustandVon = (a: Auswahl, id: string): Zustand => (a.ausblenden.includes(id) ? "ausgeblendet" : a.oben.includes(id) ? "oben" : "sichtbar");

export interface Zeile {
  id: string;
  /** Bibliotheken, in denen der Titel vorkommt (Namen) */
  gruppen?: readonly string[];
}

export interface Filter {
  suche: string;
  /** Nur Titel aus dieser Bibliothek; `null` = alle */
  gruppe: string | null;
  zustand: Zustand | null;
}

/**
 * Gefilterte Zeilen. Die Auswahl hängt an den Titeln, nicht an der Liste: was gerade herausgefiltert ist, behält seinen Zustand.
 * Die Reihenfolge der Zeilen bleibt wie geliefert.
 */
export function filtere<Z extends Zeile>(zeilen: readonly Z[], a: Auswahl, f: Filter, text: (z: Z) => string): Z[] {
  const q = normalisiere(f.suche.trim());
  const oben = new Set(a.oben);
  const aus = new Set(a.ausblenden);
  return zeilen.filter((z) => {
    if (f.gruppe !== null && !z.gruppen?.includes(f.gruppe)) return false;
    if (f.zustand) {
      const zu: Zustand = aus.has(z.id) ? "ausgeblendet" : oben.has(z.id) ? "oben" : "sichtbar";
      if (zu !== f.zustand) return false;
    }
    return q === "" || normalisiere(text(z)).includes(q);
  });
}

/** Pin lösen: nimmt den Titel nur aus `oben`. Ob er ausgeblendet ist, bleibt, wie es ist. */
export const loesePin = (a: Auswahl, id: string): Auswahl => ({ ausblenden: a.ausblenden, oben: a.oben.filter((x) => x !== id) });

/**
 * Setzt den Zustand eines Titels. Anpinnen hängt hinten an, Ausblenden nimmt den Pin zurück (ein Titel ist nie beides),
 * ein Titel im Zielzustand bleibt unverändert. Überschreiten der Grenze ändert nichts (`null` = nicht möglich).
 */
export function setzeZustand(a: Auswahl, id: string, zu: Zustand, max: { ausblenden: number; oben: number }): Auswahl | null {
  if (zustandVon(a, id) === zu) return a;
  const ohne = { ausblenden: a.ausblenden.filter((x) => x !== id), oben: a.oben.filter((x) => x !== id) };
  if (zu === "oben") return ohne.oben.length >= max.oben ? null : { ausblenden: ohne.ausblenden, oben: [...ohne.oben, id] };
  if (zu === "ausgeblendet") return ohne.ausblenden.length >= max.ausblenden ? null : { oben: ohne.oben, ausblenden: [...ohne.ausblenden, id] };
  return ohne;
}
