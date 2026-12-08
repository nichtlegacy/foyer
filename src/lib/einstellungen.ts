import type { BibliothekYaml } from "./bibliotheken";
import type { ZuletztModus } from "./zuletzt";

/**
 * Einstellungen der Weboberfläche (docs/configuration.md): rein und ohne server-only, damit Oberfläche, Aktionen und Tests
 * dieselben Typen benutzen. Der Speicher und die Überlagerung von `foyer.yaml` stehen in src/server/instanz.ts und einstellungen.ts.
 */
export const ABSCHNITTE = ["allgemein", "zuletzt", "live", "hinweise", "bibliotheken", "sammlungen"] as const;
export type Abschnitt = (typeof ABSCHNITTE)[number];

export const istAbschnitt = (a: unknown): a is Abschnitt => typeof a === "string" && (ABSCHNITTE as readonly string[]).includes(a);

/** Der Inhalt je Abschnitt, wie er gespeichert wird (ersetzt den Abschnitt aus foyer.yaml; `allgemein` je Feld, `akzent: null` = kein Akzent) */
export interface Werte {
  allgemein: { name?: string; akzent?: string | null };
  zuletzt: { modus: ZuletztModus };
  /** `anzeigen`: „Gerade läuft“ überhaupt zeigen; `alleStreams`: dann alle Streams statt nur der sichtbaren (wirkt nur bei `anzeigen`) */
  live: { anzeigen: boolean; alleStreams: boolean };
  hinweise: Partial<Record<"start" | "bibliothek" | "wuensche" | "hilfe", string>>;
  bibliotheken: BibliothekYaml[];
  sammlungen: { ausblenden: string[]; oben: string[] };
}

export type Ergebnis = { ok: true; rev: number } | { ok: false; grund: "konflikt" | "ungueltig" | "gesperrt" | "limit" | "quelle" | "fehler"; felder?: string[] };

export interface AbschnittStand<A extends Abschnitt> {
  /** Was gerade gilt */
  wirksam: Werte[A];
  /** Was foyer.yaml (bzw. der Standard) sagt */
  yaml: Werte[A];
  quelle: "yaml" | "oberflaeche";
  /** 0 = nie gespeichert */
  rev: number;
  /** ISO */
  geaendert?: string;
  /** Die gespeicherte Zeile ist ungültig (fail closed ist aktiv) */
  ungueltig?: boolean;
}

/** Obergrenze für den gespeicherten Wert eines Abschnitts (UTF-8-JSON) */
export const MAX_WERT_BYTES = 64 * 1024;
