import "server-only";
import { erzeuge, type Sprache } from "@/i18n";
import { spracheConfig } from "./config";

let memo: Sprache | undefined;

/** Texte und Formate der Instanz (FOYER_LOCALE, FOYER_TIMEZONE) für Server-Komponenten, Metadaten und Daten, die in der Oberfläche landen. */
export function sprache(): Sprache {
  if (!memo) {
    const { locale, zeitzone } = spracheConfig();
    memo = erzeuge(locale, zeitzone);
  }
  return memo;
}
