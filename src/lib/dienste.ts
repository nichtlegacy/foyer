/**
 * Optionale Dienste einer Instanz (docs/configuration.md): Seerr und Uptime Kuma. Rein und ohne Zugangsdaten,
 * damit sich jede Kombination testen lässt; die Quelle mit Umgebung und foyer.yaml steht in src/server/dienste.ts.
 */
export interface Dienste {
  seerr: boolean;
  kuma: boolean;
}

export type DienstName = keyof Dienste;

/** Alles an (Testdaten, Standard für reine Anzeige-Logik) */
export const ALLE_DIENSTE: Dienste = { seerr: true, kuma: true };

interface Umgebung {
  SEERR_URL?: string;
  SEERR_KEY?: string;
  KUMA_URL?: string;
  KUMA_SLUG?: string;
}

/**
 * Seerr braucht URL und Schlüssel; Kuma URL, Slug und mindestens einen Dienst in foyer.yaml (`kuma.dienste`, keine
 * automatische Erkennung). Ohne Umgebung (Fixtures, Build, ungültige Konfiguration): nichts.
 */
export function ermittleDienste(env: Umgebung | undefined, kumaDienste: number): Dienste {
  return { seerr: !!(env?.SEERR_URL && env.SEERR_KEY), kuma: !!(env?.KUMA_URL && env.KUMA_SLUG) && kumaDienste > 0 };
}
