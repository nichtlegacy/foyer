import type { Beliebt, BeliebtListen, BeliebtNach } from "./typen";

const NACH: BeliebtNach[] = ["personen", "plays", "sekunden"];

/** Je sechs Titel nach Personen, Wiedergaben und Spielzeit; Gleichstand nach Personen, dann Wiedergaben. Titel ohne Wert fallen aus der Liste. */
export function nachListen(alle: Beliebt[]): BeliebtListen {
  const liste = (k: BeliebtNach) =>
    alle
      .filter((b) => b[k] > 0)
      .sort((a, b) => b[k] - a[k] || b.personen - a.personen || b.plays - a.plays)
      .slice(0, 6);
  return Object.fromEntries(NACH.map((k) => [k, liste(k)])) as BeliebtListen;
}
