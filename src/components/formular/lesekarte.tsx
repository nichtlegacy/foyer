import type { ReactNode } from "react";
import css from "./formular.module.css";

/** Karte ohne Speichern (nur lesen oder Sichern): Kopf wie die `Abschnittskarte`, darunter der Inhalt */
export function Lesekarte({ id, titel, beschreibung, children }: { id?: string; titel: string; beschreibung?: string; children: ReactNode }) {
  return (
    <section id={id} className={css.karte} aria-labelledby={id ? `${id}-titel` : undefined} tabIndex={id ? -1 : undefined}>
      <header className={css.kopf}>
        <div>
          <h2 id={id ? `${id}-titel` : undefined}>{titel}</h2>
          {beschreibung && <p>{beschreibung}</p>}
        </div>
      </header>
      <div className={css.koerper}>{children}</div>
    </section>
  );
}
