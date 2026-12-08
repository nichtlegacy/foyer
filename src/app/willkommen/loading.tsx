import { Wortmarke } from "@/components/wortmarke";
import { instanz } from "@/server/instanz";
import { sprache } from "@/server/sprache";
import s from "./willkommen.module.css";

/**
 * Onboarding lädt (Geräte aus Tautulli): dieselbe Hülle wie `Rahmen` (Kopf, Bühne, Fuß), damit nie kurz die Hauptnavigation des Root-Layouts
 * erscheint (`.huelle` blendet sie aus) und die Leiste unten schon steht. Bühne und Knöpfe sind Platzhalter.
 */
export default function Laden() {
  const { name } = instanz();
  return (
    <div className={s.huelle} aria-busy="true" aria-label={sprache().t.onboarding.laedt}>
      <header className={s.kopf}>
        <div className={s.kopfIn}>
          <span className="brand">
            <span className="mark">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8 5.5v13l10.5-6.5z" />
              </svg>
            </span>
            <span className={s.wortmarke}>
              <Wortmarke name={name} />
            </span>
          </span>
          <div className={s.fort}>
            <span className="sk" style={{ width: 96, height: 14, margin: "3px auto" }} />
            <div className={s.leiste} aria-hidden="true" />
          </div>
          <span className={`sk ${s.skip}`} style={{ width: 100, padding: 0 }} aria-hidden="true" />
        </div>
      </header>
      <div className={s.buehne}>
        <span className="sk" style={{ width: "60%", height: 41 }} />
        <span className="sk" style={{ width: "100%", height: 20, marginTop: 20 }} />
        <span className="sk" style={{ width: "70%", height: 20, marginTop: 8 }} />
      </div>
      <footer className={s.fuss}>
        <div className={s.fussIn}>
          <span />
          <span className="sk" style={{ width: 176, height: 44, borderRadius: 8 }} />
        </div>
      </footer>
    </div>
  );
}
