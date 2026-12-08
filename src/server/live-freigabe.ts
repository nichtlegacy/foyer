import "server-only";
import { liveFrei } from "@/lib/bibliotheken";
import { bibliothekenInfo } from "./bibliotheken";
import { instanz } from "./instanz";

/** Was `live.alleStreams` freigibt: nur Bibliotheken aus `frei`; `null` = keine Einschränkung (nichts ausgeblendet) */
export interface LiveFreigabe {
  frei: ReadonlySet<number> | null;
  /** Gilt die Freigabe noch? Der Bild-Proxy fragt unmittelbar vor der Antwort: der Betreiber kann sie abschalten, während das Bild noch geholt wird */
  gilt?: () => boolean;
}

/**
 * Die Freigabe von `live.alleStreams` für Anzeige (live.ts), Bild-Proxy und Verwaltung: eine Stelle, damit alle drei dasselbe zeigen.
 * `null`: Plex ist nicht auswertbar, nichts wird gezeigt. Ist etwas ausgeblendet, zählt nur ein frischer Stand der Bibliotheken aus Plex
 * (höchstens 30 s alt, sonst `null`): Mit dem üblichen, bis zu 1 h alten Stand bliebe eine Bibliothek, die in Plex gerade auf den
 * Namen einer ausgeblendeten umbenannt oder unter ihm neu angelegt wurde, für Personen ohne Freigabe sichtbar.
 */
export async function liveFreigabe(): Promise<LiveFreigabe | null> {
  const i = instanz();
  // Gespeicherte Bibliotheksliste ungültig (docs/security-design.md, fail closed): nichts ist frei, Plex wird dafür nicht gebraucht
  if (i.gesperrt?.bibliotheken) return { frei: new Set() };
  const konfiguriert = i.bibliotheken.some((b) => b.ausblenden);
  const bibliotheken = await bibliothekenInfo(konfiguriert);
  return bibliotheken ? { frei: liveFrei(bibliotheken, false, konfiguriert) } : null;
}
