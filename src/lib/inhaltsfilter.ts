/**
 * Inhaltsfilter einer Plex-Freigabe (shared_servers: filterMovies, filterTelevision, filterMusic, filterAll).
 * Rein und ohne Netz. Ausgewertet wird, was sicher auswertbar ist: Label-Ausschlüsse (`label!=4K`, `label!=A,B`).
 * Alles andere (Altersfreigabe, Einschluss `label=X`, unbekannte Felder) gilt als „nicht auswertbar“: dann sind
 * alle Titel dieser Art verborgen (fail closed). Siehe docs/security-design.md → Content filter.
 */
export type Medium = "movie" | "show" | "artist";

export interface Filter {
  /** Ausgeschlossene Labels, klein geschrieben */
  ohne: string[];
  /** Filter nicht auswertbar: alle Titel dieser Art bleiben verborgen */
  gesperrt: boolean;
}

export type InhaltsFilter = Record<Medium, Filter>;

export const KEIN_FILTER: InhaltsFilter = { movie: { ohne: [], gesperrt: false }, show: { ohne: [], gesperrt: false }, artist: { ohne: [], gesperrt: false } };

export const istLeer = (f: Filter) => f.ohne.length === 0 && !f.gesperrt;
export const keinFilter = (f: InhaltsFilter) => istLeer(f.movie) && istLeer(f.show) && istLeer(f.artist);

const ENTITAETEN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };
/** XML-Attributwert → Text (die Antwort von plex.tv schreibt `&` als `&amp;`) */
export const entschluesselt = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (_, n: string) => ENTITAETEN[n]);

/**
 * Ein Filterwert, wie Plex ihn speichert: Bedingungen durch `|` oder `&` getrennt, Werte einer Bedingung durch `,`.
 * Leer: kein Filter. Unlesbar oder nicht unterstützt: gesperrt.
 */
export function parseFilter(roh: string): Filter {
  const ohne: string[] = [];
  let gesperrt = false;
  for (const bed of entschluesselt(roh).split(/[|&]/)) {
    const t = bed.trim();
    if (!t) continue;
    const m = /^label!=(.+)$/i.exec(t);
    if (!m) {
      gesperrt = true;
      continue;
    }
    for (const w of m[1].split(",")) {
      let wert: string;
      try {
        wert = decodeURIComponent(w).trim().toLowerCase();
      } catch {
        gesperrt = true;
        continue;
      }
      if (wert) ohne.push(wert);
      else gesperrt = true;
    }
  }
  return { ohne: [...new Set(ohne)].sort(), gesperrt };
}

const verbinde = (a: Filter, b: Filter): Filter => ({ ohne: [...new Set([...a.ohne, ...b.ohne])].sort(), gesperrt: a.gesperrt || b.gesperrt });

/**
 * Filter je Art aus den Attributen einer Freigabe (Name → Wert). `filterAll` und unbekannte `filter…`-Felder gelten für alle Arten,
 * `filterPhotos` ist ohne Bedeutung (der Guide zeigt keine Fotos).
 */
export function filterAusAttributen(attr: Record<string, string>): InhaltsFilter {
  const f: InhaltsFilter = { movie: { ...KEIN_FILTER.movie }, show: { ...KEIN_FILTER.show }, artist: { ...KEIN_FILTER.artist } };
  const fuer: Record<string, Medium[]> = { filterMovies: ["movie"], filterTelevision: ["show"], filterMusic: ["artist"], filterPhotos: [] };
  for (const [name, wert] of Object.entries(attr)) {
    if (!/^filter/i.test(name) || !wert.trim()) continue;
    const p = parseFilter(wert);
    for (const m of fuer[name] ?? (["movie", "show", "artist"] as Medium[])) f[m] = verbinde(f[m], p);
  }
  return f;
}

/** Schlüssel für Zwischenspeicher, die je Filter getrennt sein müssen */
export const filterSchluessel = (f: Filter) => JSON.stringify(f.gesperrt ? null : f.ohne);
