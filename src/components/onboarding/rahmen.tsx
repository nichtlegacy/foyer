"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { abschliessen, gehe, merkeSchritt, ueberspringen } from "@/app/willkommen/actions";
import s from "@/app/willkommen/willkommen.module.css";
import { FORM_ID } from "@/lib/onboarding";
import { useInstanz } from "@/components/instanz-kontext";
import { useSprache } from "@/components/sprache-kontext";
import { Markenzeichen } from "@/components/markenzeichen";
import { Wortmarke } from "@/components/wortmarke";

/** Schritt innerhalb einer geführten Anleitung (1 bis n); die Hülle hält ihn, damit Weiter und Zurück im Fuß ihn ohne Neuladen ändern. */
const TeilKontext = createContext<{ i: number; setze: (i: number) => void }>({ i: 1, setze: () => {} });
export const useTeil = () => useContext(TeilKontext);

interface Props {
  /** Schlüssel der aktuellen Ansicht; wechselt er, läuft die Übergangsanimation und der Fokus springt auf die Überschrift */
  aktuell: string;
  stufe: number;
  /** Anzahl der Stufen („Schritt 3 von 9“); ohne Seerr eine weniger */
  stufen: number;
  /** Position der Ansicht im Ablauf (ab 0) und Anzahl aller Ansichten, für die Fortschrittsleiste */
  index: number;
  anzahl: number;
  /** Nur in geführten Anleitungen: Anzahl der Schritte und der aktuelle (ab 1). Weiter und Zurück laufen dann clientseitig, gespeichert wird im Hintergrund. */
  teile?: number;
  start?: number;
  /** Beschriftung von Weiter auf dem letzten Schritt einer Anleitung */
  abschlussText?: string;
  /** Breitere Bühne (Geräteauswahl, Anleitungen) */
  breit?: boolean;
  zurueck: string | null;
  /** Zielschlüssel, "vor" (Geräteauswahl) oder null auf der letzten Ansicht */
  weiter: string | null;
  weiterText: string;
  /** Nur in Geräte-Anleitungen: zweiter Knopf, der den Rest dieses Geräts überspringt und zur nächsten Ansicht geht (Titel für Tooltip und Vorlesen) */
  ueberspringen?: string;
  /** Anzahl vorgewählter Geräte, nur auf der Geräteauswahl: ohne Gerät bleibt Weiter gesperrt */
  wahlAnfang?: number;
  children: ReactNode;
}

/** Schaltfläche, die während einer laufenden Aktion gesperrt ist. */
function Knopf({ className, gesperrt, children, ...rest }: React.ComponentProps<"button"> & { gesperrt?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} form={FORM_ID} disabled={gesperrt || pending} {...rest}>
      {children}
    </button>
  );
}

/**
 * Hülle des Onboardings: oben Logo, Fortschritt und Überspringen, unten Zurück und Weiter (am Handy fest am Rand).
 * Ein (leeres) Formular löst die Server Action `gehe` aus, die Knöpfe hängen per form-Attribut daran: funktioniert auch ohne JavaScript, die Tastatur
 * (Enter und Pfeil rechts = Weiter, Pfeil links = Zurück) und der Fokus auf die neue Überschrift kommen per JS dazu.
 */
export function Rahmen({ aktuell, stufe, stufen, index, anzahl, teile, start = 1, abschlussText, breit, zurueck, weiter, weiterText, ueberspringen: geraetSkip, wahlAnfang, children }: Props) {
  const { name } = useInstanz();
  const { t: tx } = useSprache();
  const weiterRef = useRef<HTMLButtonElement>(null);
  const zurueckRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const vorher = useRef(`${aktuell}:${start}`);
  // Auswahl auf der Geräteauswahl; gilt nur für die Ansicht, in der sie gemacht wurde
  const [wahl, setWahl] = useState({ key: aktuell, n: wahlAnfang ?? 0 });
  const n = wahl.key === aktuell ? wahl.n : (wahlAnfang ?? 0);
  const gesperrt = wahlAnfang !== undefined && n === 0;
  // Schritt in der Anleitung; folgt `aktuell`, beim Wechsel der Ansicht beginnt er bei `start`
  const [pos, setPos] = useState({ key: aktuell, i: start });
  if (pos.key !== aktuell) setPos({ key: aktuell, i: start });
  const i = pos.key === aktuell ? pos.i : start;
  // Die Knöpfe haben je Zweck einen eigenen key: ein Knopf, der beim Klick von type=button zu type=submit wird, würde sonst noch im selben Klick das Formular absenden
  const t = teile ?? 0;
  const innen = t > 0;
  const setze = (neu: number) => {
    if (neu < 1 || neu > t) return;
    setPos({ key: aktuell, i: neu });
    // Speichern im Hintergrund, die Seite lädt nicht neu
    void merkeSchritt(`${aktuell}:${neu}`);
  };
  const fortschritt = ((innen ? index + i / t : index + 1)) / anzahl;

  useEffect(() => {
    const marke = `${aktuell}:${i}`;
    if (vorher.current === marke) return;
    vorher.current = marke;
    window.scrollTo(0, 0);
    const h = document.querySelector<HTMLElement>("[data-fokus], .step h2");
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  }, [aktuell, i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target instanceof Element ? e.target : document.body;
      // Bildansicht, Suche und Texteingaben behalten ihre Tasten
      if (document.querySelector("dialog[open]") || t.closest("dialog, input:not([type=checkbox]), textarea, select, [role=dialog]")) return;
      if (e.key === "ArrowRight" || (e.key === "Enter" && !t.closest("button, a, summary"))) {
        e.preventDefault();
        weiterRef.current?.click();
      } else if (e.key === "ArrowLeft") {
        zurueckRef.current?.click();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const letzte = weiter === null;
  return (
    <div className={`${s.huelle}${breit ? ` ${s.breit}` : ""}`}>
      <form id={FORM_ID} action={gehe} ref={formRef} hidden />
      <header className={s.kopf}>
        <div className={s.kopfIn}>
          <Link className="brand" href="/">
            <span className="mark">
              <Markenzeichen />
            </span>
            <span className={s.wortmarke}>
              <Wortmarke name={name} />
            </span>
          </Link>
          <div className={s.fort}>
            <span>{tx.onboarding.schrittVon(stufe, stufen)}</span>
            <div className={s.leiste} aria-hidden="true">
              <i style={{ width: `${Math.round(Math.max(fortschritt, 0.04) * 100)}%` }} />
            </div>
          </div>
          <Knopf className={s.skip} formAction={ueberspringen} formNoValidate type="submit">
            {tx.onboarding.ueberspringen}
          </Knopf>
        </div>
      </header>

      <div
        className={s.buehne}
        onChange={() => {
          if (wahlAnfang !== undefined && formRef.current) setWahl({ key: aktuell, n: new FormData(formRef.current).getAll("geraet").length });
        }}
      >
        <TeilKontext.Provider value={{ i, setze }}>
          <div className={s.wechsel} key={aktuell}>
            {children}
          </div>
        </TeilKontext.Provider>
      </div>

      <footer className={s.fuss}>
        <div className={s.fussIn}>
          {innen && i > 1 ? (
            <Knopf key="schritt-zurueck" className="btn soft" type="button" onClick={() => setze(i - 1)} ref={zurueckRef} aria-label={geraetSkip ? tx.onboarding.zurueck : undefined}>
              <ArrowLeft aria-hidden />
              {geraetSkip ? <span className={s.lang}>{tx.onboarding.zurueck}</span> : tx.onboarding.zurueck}
            </Knopf>
          ) : zurueck ? (
            <Knopf key="ansicht-zurueck" className="btn soft" name="ziel" value={zurueck} type="submit" formNoValidate ref={zurueckRef} aria-label={geraetSkip && innen && i < t ? tx.onboarding.zurueck : undefined}>
              <ArrowLeft aria-hidden />
              {geraetSkip && innen && i < t ? <span className={s.lang}>{tx.onboarding.zurueck}</span> : tx.onboarding.zurueck}
            </Knopf>
          ) : (
            <span />
          )}
          <div className={s.rechts}>
          {geraetSkip && innen && i < t && weiter && (
            <Knopf key="geraet-ueberspringen" className={`btn text ${s.geraetSkip}`} name="ziel" value={weiter} type="submit" formNoValidate title={geraetSkip} aria-label={geraetSkip}>
              {tx.onboarding.geraetUeberspringen}
            </Knopf>
          )}
          {letzte ? (
            <Knopf key="abschluss" className="btn primary" formAction={abschliessen} type="submit" formNoValidate ref={weiterRef}>
              <Check aria-hidden />
              {weiterText}
            </Knopf>
          ) : innen && i < t ? (
            <Knopf key="schritt-weiter" className="btn primary" type="button" onClick={() => setze(i + 1)} ref={weiterRef}>
              {geraetSkip ? (
                <>
                  <span className={s.lang}>{weiterText}</span>
                  <span className={s.kurz}>{tx.onboarding.weiter}</span>
                </>
              ) : (
                weiterText
              )}
              <ArrowRight aria-hidden />
            </Knopf>
          ) : (
            <Knopf key="ansicht-weiter" className="btn primary" name="ziel" value={weiter} type="submit" gesperrt={gesperrt} ref={weiterRef}>
              {innen && abschlussText ? abschlussText : wahlAnfang !== undefined && n > 0 ? tx.onboarding.mitGeraetenWeiter(n) : weiterText}
              <ArrowRight aria-hidden />
            </Knopf>
          )}
          </div>
        </div>
      </footer>
    </div>
  );
}
