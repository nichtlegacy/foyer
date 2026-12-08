import { de, type Texte } from "./de";
import { STANDARD_LOCALE, type Locale } from "./locales";

export { LOCALES, STANDARD_LOCALE, type Locale } from "./locales";
export type { Texte } from "./de";

/** Ein Wörterbuch je Sprache. Der Typ von `de` ist der Vertrag: jede Sprache hat genau dieselben Schlüssel (src/i18n/paritaet.test.ts). */
export const WOERTERBUECHER: Record<Locale, Texte> = { de };

/** Zahlen, Daten und Vergleiche in der Sprache und der Zeitzone der Instanz (Zeitzone und Sprache sind getrennt: FOYER_TIMEZONE, FOYER_LOCALE). */
export interface Format {
  zahl: (v: number, optionen?: Intl.NumberFormatOptions) => string;
  /** Datum und Uhrzeit; ohne `timeZone` in `optionen` gilt die Zeitzone der Instanz. Immer Felder angeben (day, month, hour …). */
  datum: (d: Date | number | string, optionen: Intl.DateTimeFormatOptions) => string;
  vergleich: (a: string, b: string, optionen?: Intl.CollatorOptions) => number;
}

/** Texte und Formate für den Server und, über `useSprache()`, für Client-Komponenten. */
export interface Sprache {
  locale: Locale;
  zeitzone: string;
  t: Texte;
  f: Format;
}

export function erzeuge(locale: Locale = STANDARD_LOCALE, zeitzone = "Europe/Berlin"): Sprache {
  const t = WOERTERBUECHER[locale];
  const tag = t.meta.intl;
  return {
    locale,
    zeitzone,
    t,
    f: {
      zahl: (v, o) => v.toLocaleString(tag, o),
      datum: (d, o) => new Date(d).toLocaleString(tag, { timeZone: zeitzone, ...o }),
      vergleich: (a, b, o) => a.localeCompare(b, tag, o),
    },
  };
}
