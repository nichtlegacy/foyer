"use client";

import { CircleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";
import css from "./formular.module.css";

export interface FeldProps {
  label: string;
  wert: string;
  onChange: (wert: string) => void;
  /** Ein Satz unter der Beschriftung, was das Feld bewirkt */
  hilfe?: string;
  /** Fehlertext; gesetzt heißt das Feld ungültig (`aria-invalid`) */
  fehler?: string;
  /** Grenze in Zeichen (UTF-16 wie beim Server); darüber färbt sich der Zähler und das Feld ist ungültig, getippt wird nicht gesperrt */
  max?: number;
  /** „12 von 280“ – nötig mit `max` */
  zaehler?: (n: number, max: number) => string;
  placeholder?: string;
  gesperrt?: boolean;
  name?: string;
  autoComplete?: string;
}

/** Beschriftung, Hilfe, Fehler und Zähler um ein Eingabeelement; `describedby` verbindet sie mit dem Feld. */
function Rahmen({ id, label, hilfe, fehler, ueber, zaehlerText, children }: { id: string; label: string; hilfe?: string; fehler?: string; ueber: boolean; zaehlerText?: string; children: (a: { "aria-describedby"?: string; "aria-invalid": boolean }) => ReactNode }) {
  const ids = [hilfe && `${id}-hilfe`, fehler && `${id}-fehler`, zaehlerText && `${id}-zaehler`].filter(Boolean).join(" ");
  return (
    <div className={css.feld}>
      <label className={css.label} htmlFor={id}>
        {label}
      </label>
      {hilfe && (
        <p className={css.hilfe} id={`${id}-hilfe`}>
          {hilfe}
        </p>
      )}
      {children({ "aria-describedby": ids || undefined, "aria-invalid": Boolean(fehler) || ueber })}
      {(fehler || zaehlerText) && (
        <div className={css.fuss}>
          {fehler ? (
            <p className={css.fehler} id={`${id}-fehler`}>
              <CircleAlert aria-hidden />
              {fehler}
            </p>
          ) : (
            <span />
          )}
          {zaehlerText && (
            <span className={css.zaehler} id={`${id}-zaehler`} data-ueber={ueber ? "" : undefined}>
              {zaehlerText}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function useFeld(p: FeldProps) {
  const id = useId();
  const n = p.wert.length;
  const ueber = p.max !== undefined && n > p.max;
  return { id, ueber, zaehlerText: p.max !== undefined && p.zaehler ? p.zaehler(n, p.max) : undefined };
}

/** Einzeiliges Textfeld, kontrolliert (der Aufrufer hält den Wert, auch nach dem Speichern). */
export function Textfeld(p: FeldProps) {
  const { id, ueber, zaehlerText } = useFeld(p);
  return (
    <Rahmen id={id} label={p.label} hilfe={p.hilfe} fehler={p.fehler} ueber={ueber} zaehlerText={zaehlerText}>
      {(a) => <input {...a} id={id} name={p.name} className={css.eingabe} type="text" value={p.wert} placeholder={p.placeholder} disabled={p.gesperrt} autoComplete={p.autoComplete ?? "off"} onChange={(e) => p.onChange(e.target.value)} />}
    </Rahmen>
  );
}

/** Mehrzeiliger Text (Hinweise), sonst wie `Textfeld`. */
export function Textbereich(p: FeldProps & { zeilen?: number }) {
  const { id, ueber, zaehlerText } = useFeld(p);
  return (
    <Rahmen id={id} label={p.label} hilfe={p.hilfe} fehler={p.fehler} ueber={ueber} zaehlerText={zaehlerText}>
      {(a) => <textarea {...a} id={id} name={p.name} className={css.eingabe} rows={p.zeilen ?? 4} value={p.wert} placeholder={p.placeholder} disabled={p.gesperrt} onChange={(e) => p.onChange(e.target.value)} />}
    </Rahmen>
  );
}

export { Rahmen as FeldRahmen };
