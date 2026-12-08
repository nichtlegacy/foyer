"use client";

import { ChevronDown, ChevronUp, GripVertical, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { verschiebe, zielIndex } from "@/lib/formular";
import css from "./formular.module.css";

export interface SortierEintrag {
  id: string;
  label: string;
  /** Zweite Zeile unter dem Namen */
  meta?: string;
  /** Zeichen vor dem Namen (18 px) */
  icon?: ReactNode;
}

export interface SortierTexte {
  hoch: (name: string) => string;
  runter: (name: string) => string;
  /** Ansage für Screenreader nach dem Verschieben: „Anime jetzt an Position 2 von 5“ */
  ansage: (name: string, position: number, von: number) => string;
  ziehen?: (name: string) => string;
  entfernen?: (name: string) => string;
}

interface Zug {
  von: number;
  ziel: number;
  dy: number;
  /** Höhe der gezogenen Zeile samt Abstand: so weit rücken die Nachbarn */
  schritt: number;
}

/**
 * Sortierbare Liste. Grundlage sind die Knöpfe „nach oben/unten“ je Zeile und die Tastatur (Alt + Pfeil hoch/runter auf einem Sortierknopf);
 * der Fokus bleibt auf dem bewegten Eintrag, die Ansage kommt über eine Live-Region. Ziehen am Griff ist Zusatz (Pointer-Events,
 * Maus und Touch, Escape bricht ab); bewegt wird nur per `translate`. Die Liste ist kontrolliert: `onChange` liefert die neue Reihenfolge der IDs.
 * `extra` setzt weitere Bedienelemente unter den Namen einer Zeile, `kopf` ein kurzes in die Kopfzeile (rechts vor den Sortierknöpfen, am Handy darunter rechts).
 */
export function Sortierliste({ beschriftung, eintraege, onChange, onEntfernen, texte, extra, kopf, gesperrt }: { beschriftung: string; eintraege: readonly SortierEintrag[]; onChange: (ids: string[]) => void; onEntfernen?: (id: string) => void; texte: SortierTexte; extra?: (e: SortierEintrag, index: number) => ReactNode; kopf?: (e: SortierEintrag, index: number) => ReactNode; gesperrt?: boolean }) {
  const uid = useId();
  const n = eintraege.length;
  const ids = eintraege.map((e) => e.id);
  const [ansage, setAnsage] = useState("");
  const [zug, setZug] = useState<Zug | null>(null);
  const liste = useRef<HTMLUListElement>(null);
  const fokus = useRef<HTMLElement | null>(null);
  const start = useRef({ y: 0, enden: [] as number[], mitte: 0, pointerId: -1 });

  // Nach dem Umsortieren bleibt der Fokus auf dem Knopf, den man gedrückt hat; ist er an der Kante gesperrt, wandert er zum Gegenstück
  useLayoutEffect(() => {
    const a = fokus.current;
    if (!a) return;
    fokus.current = null;
    if (a.isConnected && !a.matches(":disabled")) {
      if (document.activeElement !== a) a.focus();
    } else a.closest("li")?.querySelector<HTMLElement>("button[data-art]:not(:disabled)")?.focus();
  });

  const bewege = (von: number, nach: number) => {
    if (gesperrt || nach < 0 || nach >= n || nach === von) return;
    fokus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    onChange(verschiebe(ids, von, nach));
    setAnsage(texte.ansage(eintraege[von].label, nach + 1, n));
  };

  const ziehStart = (e: React.PointerEvent<HTMLElement>, i: number) => {
    if (gesperrt || n < 2 || (e.pointerType === "mouse" && e.button !== 0)) return;
    const li = [...(liste.current?.children ?? [])] as HTMLElement[];
    const r = li.map((x) => x.getBoundingClientRect());
    const abstand = r.length > 1 ? r[1].top - r[0].bottom : 0;
    start.current = { y: e.clientY, enden: r.map((x) => x.bottom), mitte: r[i].top + r[i].height / 2, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    setZug({ von: i, ziel: i, dy: 0, schritt: r[i].height + abstand });
  };
  const ziehBewegt = (e: React.PointerEvent) => {
    if (!zug || e.pointerId !== start.current.pointerId) return;
    const dy = e.clientY - start.current.y;
    setZug({ ...zug, dy, ziel: zielIndex(start.current.enden, start.current.mitte + dy) });
  };
  const ziehEnde = (e: React.PointerEvent, abbruch: boolean) => {
    if (!zug || e.pointerId !== start.current.pointerId) return;
    const z = zug;
    setZug(null);
    if (!abbruch && z.ziel !== z.von) {
      onChange(verschiebe(ids, z.von, z.ziel));
      setAnsage(texte.ansage(eintraege[z.von].label, z.ziel + 1, n));
    }
  };

  // Escape bricht das Ziehen ab: die Reihenfolge bleibt wie vor dem Ziehen
  const zieht = zug !== null;
  useEffect(() => {
    if (!zieht) return;
    const ab = (ev: KeyboardEvent) => ev.key === "Escape" && setZug(null);
    window.addEventListener("keydown", ab);
    return () => window.removeEventListener("keydown", ab);
  }, [zieht]);

  // Verschiebung der Nachbarn, damit die Lücke wandert
  const versatz = (k: number) => {
    if (!zug || k === zug.von) return 0;
    if (zug.von < zug.ziel && k > zug.von && k <= zug.ziel) return -zug.schritt;
    if (zug.von > zug.ziel && k >= zug.ziel && k < zug.von) return zug.schritt;
    return 0;
  };

  return (
    <>
      <ul className={css.liste} ref={liste} aria-label={beschriftung}>
        {eintraege.map((e, i) => (
          <li
            key={e.id}
            className={css.zeile}
            data-zieht={zug?.von === i ? "" : undefined}
            style={{ translate: zug ? `0 ${zug.von === i ? zug.dy : versatz(i)}px` : undefined }}
            onKeyDown={(ev) => {
              // nur aus den Sortierknöpfen: in Textfeldern gehört Alt + Pfeil dem Betriebssystem (Mac: Absatz springen)
              if (ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown") && (ev.target as HTMLElement).closest("[data-art]")) {
                ev.preventDefault();
                bewege(i, i + (ev.key === "ArrowUp" ? -1 : 1));
              }
            }}
          >
            <span className={css.griff} aria-hidden onPointerDown={(ev) => ziehStart(ev, i)} onPointerMove={ziehBewegt} onPointerUp={(ev) => ziehEnde(ev, false)} onPointerCancel={(ev) => ziehEnde(ev, true)} title={texte.ziehen?.(e.label)}>
              <GripVertical />
            </span>
            <span className={css.zeilenName}>
              <b id={`${uid}-n${i}`}>
                {e.icon && <span className={css.zeilenIcon}>{e.icon}</span>}
                {e.label}
              </b>
              {e.meta && <small>{e.meta}</small>}
            </span>
            {kopf && (
              <div className={css.zeilenKopf} role="group" aria-labelledby={`${uid}-n${i}`}>
                {kopf(e, i)}
              </div>
            )}
            <span className={css.zeilenKnoepfe}>
              <button type="button" className={css.icon} data-art="hoch" disabled={gesperrt || i === 0} aria-label={texte.hoch(e.label)} title={texte.hoch(e.label)} onClick={() => bewege(i, i - 1)}>
                <ChevronUp />
              </button>
              <button type="button" className={css.icon} data-art="runter" disabled={gesperrt || i === n - 1} aria-label={texte.runter(e.label)} title={texte.runter(e.label)} onClick={() => bewege(i, i + 1)}>
                <ChevronDown />
              </button>
              {onEntfernen && texte.entfernen && (
                <button type="button" className={css.icon} disabled={gesperrt} aria-label={texte.entfernen(e.label)} title={texte.entfernen(e.label)} onClick={() => onEntfernen(e.id)}>
                  <X />
                </button>
              )}
            </span>
            {extra && (
              <div className={css.zeilenExtra} role="group" aria-labelledby={`${uid}-n${i}`}>
                {extra(e, i)}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="sr" role="status" aria-live="polite">
        {ansage}
      </div>
    </>
  );
}
