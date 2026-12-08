import type { Live } from "./typen";

/** Zeigt „Gerade läuft“ alle Streams? Nur bei eingeschalteter Anzeige: `alleStreams` allein gibt nichts frei, wenn die Anzeige aus ist. */
export const alleStreamsAn = (l: { anzeigen: boolean; alleStreams: boolean }): boolean => l.anzeigen && l.alleStreams;

/**
 * Der Stand von „Gerade läuft“ nach einem Nachladen (`/api/live`): die gelieferte Liste, sonst leer. `null` (Tautulli oder Plex nicht
 * auswertbar), ein Fehler oder keine Antwort heißt nie „weiter das Alte zeigen“: ein inzwischen beendeter Stream bliebe sonst im offenen
 * Tab stehen, mit `live.alleStreams` auch für Personen ohne Freigabe.
 */
export function liveNachAntwort(antwort: unknown, jetzt: number): Live {
  const a = antwort as Partial<Live> | null;
  return a && typeof a === "object" && Array.isArray(a.streams) && typeof a.stand === "number" ? (a as Live) : { streams: [], stand: jetzt };
}
