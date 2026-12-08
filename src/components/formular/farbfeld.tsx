"use client";

import { CircleAlert, TriangleAlert } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { useSprache } from "@/components/sprache-kontext";
import { akzentKontrast, aufAkzent, MIN_KONTRAST, normalisiereHex } from "@/lib/akzent";
import css from "./formular.module.css";

export interface FarbfeldTexte {
  label: string;
  hilfe?: string;
  /** Beschriftung der Farbwahl des Browsers (Symbolknopf ohne Text) */
  farbwahl: string;
  /** Fehler bei einem Wert, der kein `#rrggbb` ist */
  ungueltig: string;
  standard: string;
  /** Wert steht für „Standard“: Hinweis, welche Farbe dann gilt */
  istStandard?: string;
  vorschauFlaeche: string;
  vorschauText: string;
  /** „Kontrast zum dunklen Grund nur 2,1 : 1 …“ */
  kontrastWarnung: (verhaeltnis: string) => string;
}

/**
 * Akzentfarbe: Hex-Feld als Hauptweg (live geprüft), dazu die Farbwahl des Browsers, zwei Vorschauflächen
 * (Text auf Akzent, Akzent als Text auf `--bg`) und eine Warnung, wenn der Akzent auf dem dunklen Grund unter 3 : 1 bleibt.
 * `wert` ist der Text im Feld, leer heißt Standard. Der Aufrufer prüft vor dem Speichern mit `normalisiereHex`.
 * Die Vorschau setzt nur lokale Eigenschaften; die Seite selbst ändert das Feld nicht.
 * Der Fehler erscheint erst, wenn man das Feld verlässt, nicht beim Tippen („#3“ ist unterwegs zu „#3a86ff“), und verschwindet, sobald der Wert stimmt.
 */
export function Farbfeld({ wert, onChange, standard, texte, gesperrt }: { wert: string; onChange: (wert: string) => void; standard: string; texte: FarbfeldTexte; gesperrt?: boolean }) {
  const id = useId();
  const { f } = useSprache();
  const hex = normalisiereHex(wert);
  const falsch = wert.trim() !== "" && hex === null;
  const [geprueft, setGeprueft] = useState(false);
  const ungueltig = falsch && geprueft;
  const wirksam = hex ?? standard;
  const verhaeltnis = akzentKontrast(wirksam);
  const zuDunkel = verhaeltnis < MIN_KONTRAST;
  const ids = [texte.hilfe && `${id}-hilfe`, ungueltig && `${id}-fehler`].filter(Boolean).join(" ");
  return (
    <div className={css.farbe}>
      <div className={css.feld}>
        <label className={css.label} htmlFor={id}>
          {texte.label}
        </label>
        {texte.hilfe && (
          <p className={css.hilfe} id={`${id}-hilfe`}>
            {texte.hilfe}
          </p>
        )}
        <div className={css.farbzeile}>
          <input type="color" className={css.farbwahl} aria-label={texte.farbwahl} value={wirksam} disabled={gesperrt} onChange={(e) => onChange(e.target.value)} />
          <input
            id={id}
            className={`${css.eingabe} ${css.hex}`}
            type="text"
            inputMode="text"
            spellCheck={false}
            autoComplete="off"
            maxLength={9}
            value={wert}
            placeholder={standard}
            disabled={gesperrt}
            autoCapitalize="none"
            autoCorrect="off"
            aria-invalid={ungueltig}
            aria-describedby={ids || undefined}
            onChange={(e) => {
              if (normalisiereHex(e.target.value) !== null || e.target.value.trim() === "") setGeprueft(false);
              onChange(e.target.value);
            }}
            onBlur={() => {
              setGeprueft(falsch);
              if (hex && hex !== wert) onChange(hex);
            }}
          />
          <button type="button" className="btn soft" disabled={gesperrt || wert === ""} onClick={() => onChange("")}>
            {texte.standard}
          </button>
        </div>
        {ungueltig && (
          <p className={css.fehler} id={`${id}-fehler`}>
            <CircleAlert aria-hidden />
            {texte.ungueltig}
          </p>
        )}
        {/* Eine Ansage für den Fehler, der erscheint, wenn man das Feld verlässt; die Region steht schon da, nur ihr Text wechselt */}
        <span className="sr" role="status">
          {ungueltig ? texte.ungueltig : ""}
        </span>
        {wert === "" && texte.istStandard && <p className={css.hilfe}>{texte.istStandard}</p>}
      </div>
      <div className={css.vorschau} style={{ "--v": wirksam, "--vo": aufAkzent(wirksam) } as CSSProperties}>
        <span className={css.vorschauFlaeche}>{texte.vorschauFlaeche}</span>
        <span className={css.vorschauText}>{texte.vorschauText}</span>
      </div>
      <div role="status" className={css.warnung}>
        {zuDunkel && !falsch && (
          <>
            <TriangleAlert aria-hidden />
            <span>{texte.kontrastWarnung(f.zahl(Math.floor(verhaeltnis * 10) / 10, { minimumFractionDigits: 1 }))}</span>
          </>
        )}
      </div>
    </div>
  );
}
