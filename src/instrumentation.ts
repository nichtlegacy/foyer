/**
 * Wird einmal je Serverprozess ausgeführt (nicht im Build): prüft die Konfiguration (nur die Namen der Variablen und Pfade in
 * foyer.yaml, nie Werte), siehe src/server/start.ts, und wärmt den Zwischenspeicher, siehe src/server/aufwaermen.ts.
 * In Produktion beendet ein Konfigurationsfehler den Prozess, damit der Container nicht still mit kaputten Seiten läuft.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { fixtureMode } = await import("./server/config");
    if (process.env.FOYER_DATA === "fixtures") {
      console.warn(
        fixtureMode()
          ? "[config] FOYER_DATA=fixtures: test data, every visitor is an admin. For development only."
          : "[config] FOYER_DATA=fixtures is ignored in production.",
      );
    }
    // Der Build startet den Server-Code ohne Konfiguration; geprüft wird erst beim Start
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { VERSION } = await import("./server/version");
      const { SCHEMA_STAND } = await import("./server/nutzer");
      console.info(`[start] Foyer ${VERSION}, database schema ${SCHEMA_STAND}`);
      const { fehler, warnungen } = (await import("./server/start")).startPruefung();
      warnungen.forEach((w) => console.warn(w));
      fehler.forEach((f) => console.error(f));
      if (fehler.length && process.env.NODE_ENV === "production") {
        console.error("[config] Foyer cannot start with this configuration. Fix the settings named above and restart (see docs/install.md, Troubleshooting).");
        process.exit(1);
      }
      try {
        (await import("./server/links")).warneFehlendeLinks();
      } catch {
        // Konfigurationsfehler sind oben schon gemeldet
      }
    }
    const { starteAufwaermen } = await import("./server/aufwaermen");
    starteAufwaermen();
  }
}
