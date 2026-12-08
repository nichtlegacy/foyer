import type { CSSProperties } from "react";
import { sprache } from "@/server/sprache";
import css from "./einstellungen.module.css";

/** Höhen der Karten in der Reihenfolge der Seite: Desktop und Handy (unter 820 px), gemessen mit den Testdaten. Die Bibliotheken wachsen mit ihrer Zahl. */
const KARTEN = [
  [545, 667],
  [292, 297],
  [380, 400],
  [1041, 1082],
  [1719, 1913],
  [1082, 1263],
  [364, 394],
  [568, 594],
] as const;

/** Platzhalter der Einstellungen: dieselbe Aufteilung wie die Seite, die Karten in ihrer gemessenen Höhe; wer die Karten ändert, misst neu */
export function EinstellungenSkelett() {
  return (
    <div className={css.layout} aria-busy="true" aria-label={sprache().t.admin.einstellungen.laedt}>
      <div className={css.marken} aria-hidden>
        <span className="sk" style={{ display: "block", height: 8 * 36 + 7 * 4 }} />
      </div>
      <div className={css.karten}>
        {KARTEN.map(([h, hm], i) => (
          <span className={`sk ${css.skKarte}`} style={{ "--h": `${h}px`, "--hm": `${hm}px` } as CSSProperties} key={i} />
        ))}
      </div>
    </div>
  );
}
