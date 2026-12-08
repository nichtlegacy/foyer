"use client";

import { useId } from "react";
import css from "./formular.module.css";

/**
 * Schalter (`role="switch"`): die ganze Zeile ist die Trefferfläche, mindestens 44 px hoch.
 * `kurz`: kompakte Form für Kopfzeilen, sichtbar steht nur der kurze Zustandstext (z. B. „Sichtbar“), der Name für Screenreader bleibt `label`.
 */
export function Schalter({ label, kurz, hilfe, an, onChange, gesperrt }: { label: string; kurz?: string; hilfe?: string; an: boolean; onChange: (an: boolean) => void; gesperrt?: boolean }) {
  const id = useId();
  if (kurz !== undefined)
    return (
      <label className={`${css.schalter} ${css.schalterKurz}`} data-gesperrt={gesperrt ? "" : undefined}>
        <span className={css.schalterKurzText} aria-hidden>
          {kurz}
        </span>
        <input type="checkbox" role="switch" aria-label={label} checked={an} disabled={gesperrt} onChange={(e) => onChange(e.target.checked)} />
      </label>
    );
  return (
    <label className={css.schalter} data-gesperrt={gesperrt ? "" : undefined}>
      <span className={css.schalterText}>
        <span className={css.label}>{label}</span>
        {hilfe && (
          <span className={css.hilfe} id={`${id}-hilfe`}>
            {hilfe}
          </span>
        )}
      </span>
      <input type="checkbox" role="switch" checked={an} disabled={gesperrt} aria-describedby={hilfe ? `${id}-hilfe` : undefined} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
