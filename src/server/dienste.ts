import "server-only";
import { ALLE_DIENSTE, ermittleDienste, type Dienste } from "@/lib/dienste";
import { config, fixtureMode, type Config } from "./config";
import { instanz } from "./instanz";

/** Umgebung, wenn sie vollständig ist; ohne (Fixture-Modus, Build) undefined statt Fehler. */
export function umgebung(): Config | undefined {
  try {
    return config();
  } catch {
    return undefined;
  }
}

let gewarnt = false;

/**
 * Welche optionalen Dienste diese Instanz hat. Einzige Stelle, an der die Oberfläche das entscheidet: Startseite, Kontomenü,
 * Onboarding, Hilfe, Suche und Bild-Proxy fragen hier. Fixtures: beides an (die Testdaten bringen Status mit).
 * Kuma ohne `kuma.dienste` in foyer.yaml: aus, einmal eine Warnung ohne Werte.
 */
export function dienste(): Dienste {
  if (fixtureMode()) return ALLE_DIENSTE;
  const env = umgebung();
  const anzahl = instanz().kuma.dienste.length;
  if (env?.KUMA_URL && env.KUMA_SLUG && anzahl === 0 && !gewarnt) {
    gewarnt = true;
    console.warn("[foyer.yaml] kuma.dienste is empty: Kuma is set up, but without services there is no status card");
  }
  return ermittleDienste(env, anzahl);
}

/** Nur für Tests */
export const _resetDienste = () => {
  gewarnt = false;
};
