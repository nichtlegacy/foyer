/**
 * Bibliotheken einer Instanz: Plex liefert Titel und Art, `foyer.yaml` ergänzt per Plex-Titel (docs/configuration.md).
 * Rein und ohne Zugangsdaten, damit es sich testen lässt; die Quelle mit Plex steht in src/server/bibliotheken.ts.
 * Die Liste liefert nur Metadaten. Sichtbar ist weiterhin nur, was in `session.libs` steht.
 */
export const MERKMALE = ["4k", "anime", "experimentell"] as const;
export type Merkmal = (typeof MERKMALE)[number];
export type BibliothekTyp = "movie" | "show" | "artist";

export interface Sektion {
  id: number;
  name: string;
  typ: BibliothekTyp;
}

/** Ein Eintrag aus `bibliotheken` in foyer.yaml */
export interface BibliothekYaml {
  name: string;
  kurz?: string;
  text?: string;
  bis?: 1080 | 2160;
  qualitaet?: string;
  standard: boolean;
  karussell?: boolean;
  zuletzt?: boolean;
  merkmale: readonly Merkmal[];
  ausblenden: boolean;
}

export interface BibliothekInfo {
  id: number;
  name: string;
  typ: BibliothekTyp;
  /** Eine Zeile für Kacheln */
  kurz?: string;
  text?: string;
  /** Höchste Auflösung, für die Skala (1080 oder 2160) */
  bis?: 1080 | 2160;
  /** Text zur Qualität, wenn die Skala nicht reicht */
  qualitaet?: string;
  /** Bekommt jede Person */
  standard: boolean;
  /** Erscheint im Karussell und in „Zuletzt hinzugefügt“; Standard: alle Film- und Serienbibliotheken */
  karussell: boolean;
  /** Erscheint in „Zuletzt hinzugefügt“, unabhängig vom Karussell; Standard: alle Film- und Serienbibliotheken */
  zuletzt: boolean;
  /** Auf der Website nie genannt (nur in der Verwaltung) */
  ausblenden: boolean;
  merkmale: readonly Merkmal[];
}

/**
 * Plex-Bibliotheken mit den Angaben aus foyer.yaml zusammenführen. Zuordnung über den Plex-Titel, exakt.
 * Reihenfolge: erst die Bibliotheken in der Reihenfolge der YAML-Einträge, dann die übrigen in Plex-Reihenfolge.
 * `unbekannt`: Positionen von YAML-Einträgen ohne passende Plex-Bibliothek (die werden ignoriert, nie ein Wert).
 * Ohne Eintrag: Standard aus Plex (Karussell und „Zuletzt hinzugefügt“ für Filme und Serien, nicht Standard, keine Merkmale, nichts ausgeblendet).
 */
export function fuehreZusammen(sektionen: readonly Sektion[], yaml: readonly BibliothekYaml[]): { liste: BibliothekInfo[]; unbekannt: number[] } {
  const nachName = new Map<string, number>();
  yaml.forEach((y, i) => nachName.has(y.name) || nachName.set(y.name, i));
  const plexNamen = new Set(sektionen.map((s) => s.name));
  const mitRang = sektionen.map((s) => {
    const i = nachName.get(s.name);
    const y = i === undefined ? undefined : yaml[i];
    const info: BibliothekInfo = {
      id: s.id,
      name: s.name,
      typ: s.typ,
      ...(y?.kurz && { kurz: y.kurz }),
      ...(y?.text && { text: y.text }),
      ...(y?.bis && { bis: y.bis }),
      ...(y?.qualitaet && { qualitaet: y.qualitaet }),
      standard: y?.standard ?? false,
      karussell: s.typ !== "artist" && (y?.karussell ?? true),
      zuletzt: s.typ !== "artist" && (y?.zuletzt ?? true),
      ausblenden: y?.ausblenden ?? false,
      merkmale: y?.merkmale ?? [],
    };
    return { info, rang: i ?? Infinity };
  });
  // Array.sort ist stabil: gleicher Rang (nicht aufgeführt) behält die Plex-Reihenfolge
  const liste = mitRang.sort((a, b) => a.rang - b.rang).map((x) => x.info);
  const unbekannt = yaml.flatMap((y, i) => (plexNamen.has(y.name) ? [] : [i]));
  return { liste, unbekannt };
}

/** Die Bibliotheken, die die Website der Person zeigen darf: freigegeben (`libs`) und nicht ausgeblendet, in der Reihenfolge der Liste */
export const sichtbareVon = (infos: readonly BibliothekInfo[], libs: readonly number[]): BibliothekInfo[] => infos.filter((b) => libs.includes(b.id) && !b.ausblenden);

/** Was eine Sitzung von ihren Bibliotheken weiß (für Suche und MDX), ohne IDs */
export interface Zugang {
  merkmale: readonly Merkmal[];
  /** Hat mindestens eine Standard-Bibliothek */
  standard: boolean;
  /** Plex-Titel der sichtbaren Bibliotheken */
  namen: readonly string[];
}

export function zugangVon(infos: readonly BibliothekInfo[], libs: readonly number[]): Zugang {
  const sicht = sichtbareVon(infos, libs);
  return { merkmale: [...new Set(sicht.flatMap((b) => b.merkmale))], standard: sicht.some((b) => b.standard), namen: sicht.map((b) => b.name) };
}

/** Hat die Person eine Bibliothek mit einem der Merkmale? `zugang` undefined heißt: nicht angemeldet. */
export function hatMerkmal(zugang: Zugang | undefined, merkmal: Merkmal | readonly Merkmal[]): boolean {
  if (!zugang) return false;
  return (typeof merkmal === "string" ? [merkmal] : merkmal).some((m) => zugang.merkmale.includes(m));
}

/** Suchwörter aus den eigenen Bibliotheken: Namen und Merkmale (nichts für Ausgeloggte) */
export const zugangWoerter = (zugang: Zugang | undefined): string => (zugang ? [...zugang.namen.map((n) => n.toLowerCase()), ...zugang.merkmale].join(" ") : "");

/**
 * Bibliotheken, aus denen `live.alleStreams` Titel und Bilder freigibt; `null` = keine Einschränkung. Ausblenden schlägt `live.alleStreams`,
 * und zwar als Positivliste: Sobald etwas ausgeblendet ist (in der Liste aus Plex oder nur in der Konfiguration, `konfiguriert`), zählt
 * nur, was sicher einer bekannten, nicht ausgeblendeten Bibliothek gehört. Eine unbekannte Bibliothek könnte die ausgeblendete sein
 * (in Plex neu angelegt, die Liste hier ist bis zu 1 h alt). `gesperrt`: die gespeicherte Liste ist ungültig, nichts ist frei
 * (docs/security-design.md, fail closed). Rein, damit Anzeige, Bild-Proxy und Verwaltung dieselbe Regel nutzen.
 */
export function liveFrei(bibliotheken: readonly BibliothekInfo[], gesperrt = false, konfiguriert = false): ReadonlySet<number> | null {
  if (gesperrt) return new Set();
  const frei = bibliotheken.filter((b) => !b.ausblenden);
  return frei.length === bibliotheken.length && !konfiguriert ? null : new Set(frei.map((b) => b.id));
}
