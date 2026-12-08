"use client";

import { useId } from "react";
import css from "./formular.module.css";

export interface Segment<W extends string> {
  wert: W;
  label: string;
}

/**
 * Segment-Auswahl als Radiogruppe im Aussehen von `.tabs3` (Pfeiltasten wählen, Tab springt hinein und heraus).
 * Statt `.tabs3` selbst, weil das Knöpfe mit `aria-pressed` sind: eine Wahl aus mehreren ist eine Radiogruppe.
 */
export function Segmente<W extends string>({ legende, hilfe, optionen, wert, onChange, gesperrt }: { legende: string; hilfe?: string; optionen: readonly Segment<W>[]; wert: W; onChange: (wert: W) => void; gesperrt?: boolean }) {
  const id = useId();
  return (
    <fieldset className={css.segmente} aria-describedby={hilfe ? `${id}-hilfe` : undefined}>
      <legend className={css.label}>{legende}</legend>
      {hilfe && (
        <p className={css.hilfe} id={`${id}-hilfe`}>
          {hilfe}
        </p>
      )}
      <div className={css.gruppe}>
        {optionen.map((o) => (
          <label className={css.option} key={o.wert}>
            <input type="radio" name={id} value={o.wert} checked={o.wert === wert} disabled={gesperrt} onChange={() => onChange(o.wert)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
