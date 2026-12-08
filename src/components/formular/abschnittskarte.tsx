"use client";

import { Check, CircleAlert, CircleDot, Info, Loader } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import css from "./formular.module.css";

export type KartenZustand = "unveraendert" | "ungespeichert" | "speichert" | "gespeichert" | "fehler";

export interface KartenTexte {
  speichern: string;
  speichert: string;
  zuruecksetzen: string;
  /** Plakette im Kopf je Zustand */
  zustand: Record<KartenZustand, string>;
  dialog: { titel: string; text: string; bestaetigen: string; abbrechen: string };
  /** Zeile statt Knöpfen, wenn die Oberfläche nur lesend ist */
  nurLesen: string;
}

const ICON = { unveraendert: null, ungespeichert: CircleDot, speichert: Loader, gespeichert: Check, fehler: CircleAlert } as const;

/**
 * Karte je Einstellungsabschnitt: Kopf mit Titel, Herkunft und Zustand, die Felder als Kinder, unten „Speichern“ und „Zurücksetzen“.
 * Zustand und Speichern gehören dem Aufrufer (kontrollierte Felder, `startTransition` + Aktion); die Karte zeigt nur an und ruft zurück.
 * „Zurücksetzen“ fragt in einem nativen `<dialog>` nach. Am Handy klebt die Leiste über der Tab-Leiste am unteren Rand.
 * `ungueltig`: ein Feld ist ungültig, Speichern bleibt aus. `fehler` steht neben den Knöpfen, der Entwurf bleibt (kein Zurücksetzen der Felder).
 * `ungueltigHinweis`: der gespeicherte Stand des Abschnitts ist ungültig; als Hinweis über den Feldern, „Zurücksetzen“ behebt es.
 */
export function Abschnittskarte({ id: anker, titel, beschreibung, herkunft, zustand, fehler, fehlerAktion, ungueltig, ungueltigHinweis, kannZuruecksetzen, gesperrt, onSpeichern, onZuruecksetzen, texte, children }: { id?: string; titel: string; beschreibung?: string; herkunft: string; zustand: KartenZustand; fehler?: string; fehlerAktion?: { label: string; onClick: () => void }; ungueltig?: boolean; ungueltigHinweis?: string; kannZuruecksetzen: boolean; gesperrt?: boolean; onSpeichern: () => void; onZuruecksetzen: () => void; texte: KartenTexte; children: ReactNode }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const Icon = ICON[zustand];
  const speichert = zustand === "speichert";
  const kannSpeichern = (zustand === "ungespeichert" || zustand === "fehler") && !ungueltig;

  // Ohne `closedby` (Safari) schließt ein Druck auf den Hintergrund den Dialog nicht von selbst: nachrüsten. Verglichen wird die Zeigerposition,
  // nicht das Ziel des Klicks, denn der Dialog ist auch das Ziel für seinen eigenen Innenabstand; Druck und Loslassen müssen außen liegen.
  useEffect(() => {
    const d = dialog.current;
    if (!d || "closedBy" in HTMLDialogElement.prototype) return;
    const aussen = (e: PointerEvent) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let gedrueckt = false;
    const runter = (e: PointerEvent) => (gedrueckt = aussen(e));
    const hoch = (e: PointerEvent) => gedrueckt && aussen(e) && d.close();
    d.addEventListener("pointerdown", runter);
    d.addEventListener("pointerup", hoch);
    return () => {
      d.removeEventListener("pointerdown", runter);
      d.removeEventListener("pointerup", hoch);
    };
  }, []);
  return (
    <section id={anker} className={css.karte} aria-labelledby={`${id}-titel`} data-zustand={zustand} tabIndex={anker ? -1 : undefined}>
      <header className={css.kopf}>
        <div className={css.kopfText}>
          <h2 id={`${id}-titel`}>{titel}</h2>
          <p className={css.herkunft}>{herkunft}</p>
          {beschreibung && <p className={css.beschreibung}>{beschreibung}</p>}
        </div>
        {/* Immer vorhanden, damit Screenreader den Wechsel („Gespeichert“) ansagen */}
        <span role="status">
          {Icon && (
            <span className={css.zustand} data-z={zustand}>
              <Icon aria-hidden className={speichert ? css.spin : undefined} />
              {texte.zustand[zustand]}
            </span>
          )}
        </span>
      </header>
      <div className={css.koerper}>
        {ungueltigHinweis && (
          <p className={`note ${css.hinweis}`}>
            <Info aria-hidden />
            <span>{ungueltigHinweis}</span>
          </p>
        )}
        {children}
      </div>
      <div className={css.leiste}>
        <p className={css.meldung} role="status" data-fehler={zustand === "fehler" && fehler ? "" : undefined}>
          {zustand === "fehler" && fehler && (
            <>
              <CircleAlert aria-hidden />
              <span>{fehler}</span>
            </>
          )}
        </p>
        {zustand === "fehler" && fehler && fehlerAktion && (
          <button type="button" className="btn soft" onClick={fehlerAktion.onClick}>
            {fehlerAktion.label}
          </button>
        )}
        {gesperrt ? (
          <p className={css.nurLesen}>{texte.nurLesen}</p>
        ) : (
          <>
            {/* aria-disabled statt disabled: der Fokus bleibt auf dem Knopf, wenn er nach dem Speichern wieder ruht */}
            <button type="button" className="btn primary" aria-disabled={!kannSpeichern} onClick={() => kannSpeichern && onSpeichern()}>
              {speichert ? texte.speichert : texte.speichern}
            </button>
            <button type="button" className="btn soft" aria-disabled={!kannZuruecksetzen || speichert} onClick={() => kannZuruecksetzen && !speichert && dialog.current?.showModal()}>
              {texte.zuruecksetzen}
            </button>
          </>
        )}
      </div>
      <dialog
        ref={dialog}
        className={css.dialog}
        aria-labelledby={`${id}-dt`}
        aria-describedby={`${id}-dx`}
        {...({ closedby: "any" } as object)}
      >
        <h1 id={`${id}-dt`}>{texte.dialog.titel}</h1>
        <p id={`${id}-dx`}>{texte.dialog.text}</p>
        <div className={css.dialogKnoepfe}>
          <button type="button" className="btn soft" autoFocus onClick={() => dialog.current?.close()}>
            {texte.dialog.abbrechen}
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              dialog.current?.close();
              onZuruecksetzen();
            }}
          >
            {texte.dialog.bestaetigen}
          </button>
        </div>
      </dialog>
    </section>
  );
}
