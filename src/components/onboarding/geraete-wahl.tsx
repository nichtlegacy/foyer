"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import s from "@/app/willkommen/willkommen.module.css";
import { Plate } from "@/components/plate";
import { useSprache } from "@/components/sprache-kontext";
import { GERAETE, type Kategorie } from "@/lib/geraete";
import { FORM_ID } from "@/lib/onboarding";
import { wahlTitel } from "./zeichen";

const GRUPPEN: Kategorie[] = ["fernseher", "handy", "konsole", "rechner", "apps"];

/** Titel und Kurzsatz je Gerät in der Sprache der Instanz (vom Server) */
export type GeraeteTexte = { slug: string; titel: string; kurz: string }[];

/**
 * Auswahlkarten zur Mehrfachauswahl, nach Art des Geräts gruppiert (ohne „Privatsphäre“, die kommt später für alle). Die Haken sind
 * native Checkboxen im Formular der Hülle; `vorgewaehlt` sind die Geräte, die Tautulli kennt oder die schon gespeichert waren.
 * Titel und Kurztext stehen je in einer Zeile, der gewählte Zustand ändert nur Farben, nie die Größe.
 */
export function GeraeteWahl({ vorgewaehlt, texte }: { vorgewaehlt: string[]; texte: GeraeteTexte }) {
  const { t } = useSprache();
  return (
    <fieldset className={s.wahl}>
      <legend className={s.nur}>{t.onboarding.auswahl.legende}</legend>
      <input type="hidden" name="wahl" value="1" form={FORM_ID} />
      {GRUPPEN.map((gruppe) => {
        const liste = GERAETE.filter((g) => g.plate && g.kategorie === gruppe);
        return (
          <section key={gruppe} className={s.wgruppe} style={{ "--n": liste.length } as CSSProperties}>
            <h2>{t.geraete.kategorien[gruppe]}</h2>
            <div className={s.karten}>
              {liste.map((g) => {
                const x = texte.find((e) => e.slug === g.slug)!;
                return (
                <label key={g.slug} className={s.karte}>
                  <input type="checkbox" name="geraet" form={FORM_ID} value={g.slug} defaultChecked={vorgewaehlt.includes(g.slug)} />
                  <Plate className={s.kPlate} plate={g.plate!} scale={g.plate!.logos.length > 1 ? 0.7 : 0.8} />
                  <span className={s.ktext}>
                    <b>{wahlTitel(g.slug, x.titel, t)}</b>
                    <small>{x.kurz}</small>
                  </span>
                  <span className={s.haken}>
                    <Check aria-hidden />
                  </span>
                </label>
                );
              })}
            </div>
          </section>
        );
      })}
    </fieldset>
  );
}
