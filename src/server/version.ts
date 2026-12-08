import "server-only";

/**
 * Version von Foyer aus package.json. Das Standalone-Image enthält package.json nicht verlässlich, deshalb setzt next.config.ts
 * sie beim Build als `FOYER_VERSION` ein (Next ersetzt den Ausdruck im Server-Code); ohne Build (Tests) bleibt es „unknown“.
 * Nur für den Start-Log und die Einstellungsseite des Owners, nie für Gäste und nicht im öffentlichen /api/health.
 */
export const VERSION: string = process.env.FOYER_VERSION || "unknown";
