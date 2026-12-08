import "server-only";
import { istLeer, keinFilter, type Filter, type InhaltsFilter, type Medium } from "@/lib/inhaltsfilter";
import { fehlerText } from "./cache";
import { titelSchluessel } from "@/lib/sammlungen";
import { parallel, QuelleFehler } from "./http";
import { instanz, type Wirksam } from "./instanz";
import { meta, sektionen, titelMitLabel, type Meta, type Sektion } from "./plex";

/**
 * Inhaltsfilter der Freigabe in der Oberfläche (docs/security-design.md → Content filter): Was Plex einer Person wegen eines
 * Filters verbirgt, zeigt der Guide ihr nirgends (Karussell, Regale, Beliebt, Statistik, Sammlungen, Bild-Proxy).
 * Die Labels je Titel kommen aus Plex (`plex.ts → titelMitLabel`, eine Abfrage je Bibliothek und Label, 10 min).
 * Schlägt das fehl, wirft der Aufruf (fail closed): lieber nichts zeigen als einen verborgenen Titel.
 */
export interface Verborgen {
  /** Alle Titel dieser Art sind verborgen: der Filter ist nicht auswertbar */
  gesperrt: Filter["gesperrt"];
  /** ratingKeys der Filme oder Serien mit ausgeschlossenem Label */
  titel: ReadonlySet<string>;
  /** Sammlung (Titel, klein geschrieben) → wie viele ihrer Einträge verborgen sind */
  sammlungen: ReadonlyMap<string, number>;
}

const NICHTS: Verborgen = { gesperrt: false, titel: new Set(), sammlungen: new Map() };

/** Schlüsselmengen der ausgeblendeten Sammlungen je wirksamer Konfiguration: `instanz()` liefert dasselbe Objekt, bis sich die Revision ändert, dann wird neu gebaut */
const ausgeblendet = new WeakMap<Wirksam, ReadonlySet<string>>();

/**
 * Hat der Betreiber diese Sammlung ausgeblendet (`sammlungen.ausblenden` in foyer.yaml oder den Einstellungen, Titel ohne Beachtung der Schreibweise)?
 * Gilt für alle. In Schleifen `instanz()` einmal holen und als `i` übergeben: so wird weder je Sammlung die Revision geprüft noch die Liste neu gerechnet.
 */
export function sammlungAusgeblendet(titel: string, i: Wirksam = instanz()): boolean {
  // Gespeicherte Einstellung ungültig (instanz.ts): fail closed, alle Sammlungen gelten als ausgeblendet
  if (i.gesperrt?.sammlungen) return true;
  let menge = ausgeblendet.get(i);
  if (!menge) ausgeblendet.set(i, (menge = new Set(i.sammlungen.ausblenden.map(titelSchluessel))));
  return menge.has(titelSchluessel(titel));
}

/** Was der Filter in einer Bibliothek verbirgt */
export async function verborgenIn(lib: Sektion, f: Filter): Promise<Verborgen> {
  if (istLeer(f)) return NICHTS;
  if (f.gesperrt) return { ...NICHTS, gesperrt: true };
  const teile = await Promise.all(f.ohne.map((l) => titelMitLabel(lib, l)));
  const titel = new Set<string>();
  const sammlungen = new Map<string, number>();
  for (const t of teile) {
    // nur ein erfolgreicher, nicht abgelaufener Stand zählt (titelMitLabel ist streng): sonst wird alles verborgen
    if (!t.ok) throw new QuelleFehler(fehlerText(t));
    for (const [rk, samml] of Object.entries(t.data)) {
      // ein Titel mit zwei ausgeschlossenen Labels zählt in seinen Sammlungen nur einmal
      if (titel.has(rk)) continue;
      titel.add(rk);
      for (const name of new Set(samml)) sammlungen.set(name, (sammlungen.get(name) ?? 0) + 1);
    }
  }
  return { gesperrt: false, titel, sammlungen };
}

/** Ist eine Sammlung mit `anzahl` Einträgen verborgen? Nur, wenn kein Eintrag übrig bleibt. Unbekannte Anzahl: verborgen, sobald einer fehlt. */
export function sammlungVerborgen(v: Verborgen, titel: string, anzahl: number | null): boolean {
  if (v.gesperrt) return true;
  const weg = v.sammlungen.get(titel.toLowerCase()) ?? 0;
  return weg > 0 && (anzahl === null || anzahl - weg <= 0);
}

/** Wie viele Einträge einer Sammlung nach dem Filter bleiben */
export const sammlungRest = (v: Verborgen, titel: string, anzahl: number) => anzahl - (v.sammlungen.get(titel.toLowerCase()) ?? 0);

/** Sicht einer Person auf Filme und Serien */
export interface Sicht {
  /** Die Person hat einen Inhaltsfilter (sonst ist alles sichtbar) */
  aktiv: boolean;
  /** Film (`movie`) oder Serie (`show`) mit diesem ratingKey sichtbar? */
  titel: (medium: Medium, ratingKey: string | number) => boolean;
  /** Dasselbe für einen Titel in einer Bibliothek (Art aus der Bibliothek); unbekannte Bibliothek: nicht sichtbar */
  inBibliothek: (bibliothek: number | null, ratingKey: string | number) => boolean;
}

const ALLES: Sicht = { aktiv: false, titel: () => true, inBibliothek: () => true };

/** Sicht der Person über alle ihre Bibliotheken; ohne Filter (die Regel) ohne Abfrage an Plex */
export async function sichtVon(session: { libs: number[]; filter: InhaltsFilter }): Promise<Sicht> {
  if (keinFilter(session.filter)) return ALLES;
  const s = await sektionen();
  if (!s.data) throw new QuelleFehler(fehlerText(s));
  const libs = s.data.filter((l) => session.libs.includes(l.id));
  const je = await Promise.all(libs.map(async (l) => [l, await verborgenIn(l, session.filter[l.typ])] as const));
  const titel = new Set(je.flatMap(([, v]) => [...v.titel]));
  const art = new Map(libs.map((l) => [l.id, l.typ]));
  const gesperrt = (m: Medium) => session.filter[m].gesperrt;
  const ist = (m: Medium, rk: string | number) => !gesperrt(m) && !titel.has(String(rk));
  return {
    aktiv: true,
    titel: ist,
    inBibliothek: (b, rk) => {
      const m = b === null ? undefined : art.get(b);
      return m !== undefined && ist(m, rk);
    },
  };
}

/** Titel aus dem Tautulli-Verlauf haben keine verlässliche Bibliotheks-ID. */
export async function sichtbareTitel(keys: readonly (number | null)[], libs: ReadonlySet<number>, sicht?: Sicht): Promise<Set<number>> {
  if (!libs.size) return new Set();
  const eindeutig = [...new Set(keys)].filter((k) => k !== null);
  const erlaubt = await parallel(eindeutig, 6, async (k) => {
    const m = await meta(String(k), sicht !== undefined).catch(() => null);
    return m && libs.has(m.bibliothek) && (!sicht?.aktiv || (
      (m.typ === "movie" || m.typ === "show") && sicht.inBibliothek(m.bibliothek, m.titelKey)
    )) ? k : null;
  });
  return new Set(erlaubt.filter((k) => k !== null));
}

/**
 * Verbirgt Plex diese Person das Objekt hinter einer Meta (Film, Serie, Staffel, Folge oder Sammlung)? Für den Bild-Proxy.
 * Ohne Filter keine Abfrage; sonst Fehler → wirft (der Proxy antwortet dann 502, nie mit dem Bild).
 */
export async function metaVerborgen(m: Meta, filter: InhaltsFilter): Promise<boolean> {
  if (m.typ === "collection" && sammlungAusgeblendet(m.titel)) return true;
  if (keinFilter(filter)) return false;
  const s = await sektionen();
  if (!s.data) throw new QuelleFehler(fehlerText(s));
  const lib = s.data.find((l) => l.id === m.bibliothek);
  // Bibliothek unbekannt: die Art ist nicht bestimmbar, also verborgen
  if (!lib) return true;
  const f = filter[lib.typ];
  if (istLeer(f)) return false;
  if (m.typ === "collection" && m.sammlungFilterUnsicher) return true;
  const v = await verborgenIn(lib, f);
  if (v.gesperrt) return true;
  if (m.typ === "collection") return sammlungVerborgen(v, m.titel, m.anzahl);
  const typen = { movie: ["movie"], show: ["show", "season", "episode"], artist: ["artist", "album", "track"] };
  return !typen[lib.typ].includes(m.typ) || !m.titelKey || v.titel.has(m.titelKey);
}
