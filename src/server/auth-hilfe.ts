import "server-only";
import { loadConfig } from "./config";

/** Öffentliche Basis-URL aus der Konfiguration, bei Konfigurationsfehlern der Origin der Anfrage. */
export function publicBase(request: Request): string {
  try {
    return loadConfig().FOYER_PUBLIC_URL;
  } catch {
    return new URL(request.url).origin;
  }
}

export const KEIN_CACHE = { "cache-control": "no-store" };
