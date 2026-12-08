import "server-only";
import { ConfigError, fixtureMode, klartextHttp, loadConfig, spracheConfig } from "./config";
import { InstanzError, ladeInstanz } from "./instanz";
import { ABSCHNITTE } from "@/lib/einstellungen";
import { einstellungenZeilen, pruefeNutzerDb, SicherungError } from "./nutzer";

/**
 * Prüfung beim Serverstart (instrumentation.ts). Die Meldungen sind Englisch, weil sie Betreiber im Container-Log lesen, und
 * nennen nur Variablennamen und Pfade in foyer.yaml, nie Werte. In Produktion beendet jeder Fehler den Prozess (Exit-Code 1),
 * statt einen Container laufen zu lassen, dessen Seiten alle scheitern.
 */
export interface Startpruefung {
  fehler: string[];
  warnungen: string[];
}

export function startPruefung(): Startpruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  try {
    // Im Fixture-Modus gibt es keine Zugänge, Sprache und Zeitzone gelten trotzdem
    if (fixtureMode()) spracheConfig();
    else loadConfig();
  } catch (e) {
    fehler.push(
      e instanceof ConfigError && e.namen.length
        ? `[config] Missing or invalid environment variables: ${e.namen.join(", ")}`
        : "[config] The environment is not readable.",
    );
  }
  try {
    ladeInstanz();
  } catch (e) {
    // Die Meldung von InstanzError nennt nur Pfade im Schema und die Art des Fehlers (Englisch, siehe instanz.ts)
    fehler.push(`[config] ${e instanceof InstanzError ? e.message : "foyer.yaml is not readable."}`);
  }
  if (!fixtureMode()) {
    try {
      pruefeNutzerDb();
    } catch (e) {
      fehler.push(
        e instanceof SicherungError
          ? "[sqlite] The automatic backup before the database migration failed, so the database was not migrated. Check the free space and the write permission of the data volume (the backup is written next to the database file)."
          : "[sqlite] The user database cannot be opened or written. Check FOYER_DB_PATH and the permissions of the data volume; it may also come from a newer Foyer version.",
      );
    }
    try {
      // Nur die Abschnittsnamen: Was in der Weboberfläche gespeichert ist, übersteuert foyer.yaml
      const aktiv = new Set(einstellungenZeilen().filter((z) => z.wert !== null).map((z) => z.abschnitt));
      const namen = ABSCHNITTE.filter((a) => aktiv.has(a));
      if (namen.length) warnungen.push(`[settings] Sections saved in the web interface override foyer.yaml: ${namen.join(", ")}. Reset them in the settings page to use foyer.yaml again.`);
    } catch {
      // Die Datenbank ist oben schon als Fehler gemeldet
    }
    if (process.env.NODE_ENV === "production" && klartextHttp()) {
      warnungen.push(
        "[security] FOYER_ALLOW_HTTP=true: FOYER_PUBLIC_URL is plain http, so the session cookie has no Secure flag and travels unencrypted. Use this only on a network you trust, never on the internet.",
      );
    }
  }
  return { fehler, warnungen };
}
