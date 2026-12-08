"use client";

import { Eye, EyeOff, Pin, PinOff, Search } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { filtere, loesePin, setzeZustand, zustandVon, type Auswahl, type Zustand } from "@/lib/formular";
import css from "./formular.module.css";
import { Segmente } from "./segmente";
import { Sortierliste, type SortierTexte } from "./sortierliste";

export interface AuswahlZeile {
  id: string;
  /** Titel */
  label: string;
  /** Bibliotheken, in denen der Titel vorkommt */
  gruppen?: readonly string[];
  /** Zweite Zeile, z. B. „12 Titel“ */
  meta?: string;
}

export interface AuswahlTexte {
  beschriftung: string;
  suche: string;
  suchePlatzhalter: string;
  gruppe: string;
  gruppeAlle: string;
  /** Filter nach Zustand */
  zustandFilter: string;
  filter: { alle: string; ausgeblendet: string; oben: string };
  zustand: Record<Zustand, string>;
  ausblenden: (titel: string) => string;
  einblenden: (titel: string) => string;
  anpinnen: (titel: string) => string;
  loesen: (titel: string) => string;
  /** „3 von 500 ausgeblendet“ */
  zaehlerAusgeblendet: (n: number, max: number) => string;
  zaehlerOben: (n: number, max: number) => string;
  /** „12 von 300 Titeln“ unter der Suche */
  treffer: (n: number, gesamt: number) => string;
  keine: string;
  /** Überschrift der Pin-Reihenfolge */
  reihenfolge: string;
  reihenfolgeTexte: SortierTexte;
}

/**
 * Auswahl aus vielen Einträgen (Sammlungstitel): Suche, Filter nach Bibliothek und Zustand, je Zeile „Anpinnen“ und „Ausblenden“.
 * Nur Text; die gefilterte Liste wird einfach gerendert, `content-visibility` spart Layout außerhalb des Bildschirms.
 * Kontrolliert: `wert` hält ausgeblendete und angepinnte Titel (Pins in Reihenfolge); der Zustand hängt an den Titeln,
 * deshalb bleibt die Auswahl beim Filtern erhalten. Die Reihenfolge der Pins ändert eine `Sortierliste` darüber.
 */
export function Auswahlliste({ zeilen, wert, onChange, max, gruppen, texte, gesperrt }: { zeilen: readonly AuswahlZeile[]; wert: Auswahl; onChange: (w: Auswahl) => void; max: { ausblenden: number; oben: number }; gruppen: readonly string[]; texte: AuswahlTexte; gesperrt?: boolean }) {
  const id = useId();
  const [suche, setSuche] = useState("");
  const [gruppe, setGruppe] = useState<string | null>(null);
  const [zustand, setZustand] = useState<Zustand | "alle">("alle");

  const sichtbar = useMemo(() => filtere(zeilen, wert, { suche, gruppe, zustand: zustand === "alle" ? null : zustand }, (z) => z.label), [zeilen, wert, suche, gruppe, zustand]);
  const nachId = useMemo(() => new Map(zeilen.map((z) => [z.id, z])), [zeilen]);
  const setze = (zeileId: string, zu: Zustand) => {
    const neu = setzeZustand(wert, zeileId, zu, max);
    if (neu) onChange(neu);
  };
  // Titel, die es nicht mehr gibt (gespeichert, aber nicht mehr in Plex), bleiben in der Auswahl und erscheinen mit ihrem Namen in der Pin-Liste
  const pins = wert.oben.map((p) => ({ id: p, label: nachId.get(p)?.label ?? p, meta: nachId.get(p)?.meta }));

  return (
    <div className={css.auswahl} role="group" aria-label={texte.beschriftung}>
      {pins.length > 0 && (
        <div className={css.pins}>
          <h3>{texte.reihenfolge}</h3>
          <Sortierliste beschriftung={texte.reihenfolge} eintraege={pins} texte={texte.reihenfolgeTexte} gesperrt={gesperrt} onChange={(ids) => onChange({ ...wert, oben: ids })} onEntfernen={(p) => onChange(loesePin(wert, p))} />
        </div>
      )}
      <search className={css.werkzeug}>
        <div className={css.suche}>
          <Search aria-hidden />
          <input className={css.eingabe} type="search" enterKeyHint="search" aria-label={texte.suche} placeholder={texte.suchePlatzhalter} value={suche} autoComplete="off" onChange={(e) => setSuche(e.target.value)} />
        </div>
        {gruppen.length > 1 && (
          <select className={css.eingabe} aria-label={texte.gruppe} value={gruppe ?? ""} onChange={(e) => setGruppe(e.target.value || null)}>
            <option value="">{texte.gruppeAlle}</option>
            {gruppen.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        )}
      </search>
      <Segmente
        legende={texte.zustandFilter}
        optionen={[
          { wert: "alle", label: texte.filter.alle },
          { wert: "ausgeblendet", label: texte.filter.ausgeblendet },
          { wert: "oben", label: texte.filter.oben },
        ]}
        wert={zustand}
        onChange={setZustand}
      />
      <p className={css.zaehlerzeile} role="status" id={`${id}-zaehler`}>
        <span>{texte.treffer(sichtbar.length, zeilen.length)}</span>
        <span data-voll={wert.ausblenden.length >= max.ausblenden ? "" : undefined}>{texte.zaehlerAusgeblendet(wert.ausblenden.length, max.ausblenden)}</span>
        <span data-voll={wert.oben.length >= max.oben ? "" : undefined}>{texte.zaehlerOben(wert.oben.length, max.oben)}</span>
      </p>
      {sichtbar.length === 0 ? (
        <p className={css.leer}>{texte.keine}</p>
      ) : (
        <ul className={css.rolle} aria-describedby={`${id}-zaehler`} tabIndex={-1}>
          {sichtbar.map((z) => {
            const zu = zustandVon(wert, z.id);
            const ausgeblendet = zu === "ausgeblendet";
            const oben = zu === "oben";
            return (
              <li key={z.id} className={css.treffer} data-z={zu}>
                <span className={css.zeilenName}>
                  <b>{z.label}</b>
                  <small>
                    {/* „Sichtbar“ ist der Regelfall: nur für Screenreader, sonst wiederholt es sich in jeder Zeile */}
                    <span className={zu === "sichtbar" ? "sr" : undefined}>{texte.zustand[zu]}</span>
                    {z.meta && <span>{z.meta}</span>}
                  </small>
                </span>
                <span className={css.zeilenKnoepfe}>
                  <button type="button" className={css.icon} data-ton="akzent" aria-pressed={oben} disabled={gesperrt || (!oben && wert.oben.length >= max.oben)} aria-label={oben ? texte.loesen(z.label) : texte.anpinnen(z.label)} title={oben ? texte.loesen(z.label) : texte.anpinnen(z.label)} onClick={() => setze(z.id, oben ? "sichtbar" : "oben")}>
                    {oben ? <PinOff /> : <Pin />}
                  </button>
                  <button type="button" className={css.icon} aria-pressed={ausgeblendet} disabled={gesperrt || (!ausgeblendet && wert.ausblenden.length >= max.ausblenden)} aria-label={ausgeblendet ? texte.einblenden(z.label) : texte.ausblenden(z.label)} title={ausgeblendet ? texte.einblenden(z.label) : texte.ausblenden(z.label)} onClick={() => setze(z.id, ausgeblendet ? "sichtbar" : "ausgeblendet")}>
                    {ausgeblendet ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
