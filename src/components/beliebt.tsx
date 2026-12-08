"use client";

import { Clock, Play, Users } from "lucide-react";
import { useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import type { Format, Texte } from "@/i18n";
import type { BeliebtListen, BeliebtNach } from "@/lib/typen";

type Eintrag = BeliebtListen[BeliebtNach][number];

/**
 * Je Sortierung: Hauptwert (mit Icon) und ein Zweitwert hinter einem Trenner. Bei Wiedergaben steht die Spielzeit dahinter,
 * bei Spielzeit die Wiedergaben; die Einheit „Wiedergaben“ steht im Schalter, unter dem Poster reicht das Icon.
 */
const spalten = (t: Texte, f: Format): Record<BeliebtNach, { name: string; Icon: typeof Users; wert: (p: Eintrag) => string; lang: (p: Eintrag) => string; zweit?: { Icon: typeof Users; wert: (p: Eintrag) => string | null } }> => {
  const { dauer } = t.beliebt;
  return {
    personen: { name: t.beliebt.nach.personen, Icon: Users, wert: (p) => t.gemein.personen(p.personen), lang: (p) => t.gemein.personen(p.personen) },
    plays: {
      name: t.beliebt.nach.plays,
      Icon: Play,
      wert: (p) => f.zahl(p.plays),
      lang: (p) => `${t.gemein.wiedergaben(p.plays)}${p.sekunden ? `, ${dauer(p.sekunden)}` : ""}`,
      zweit: { Icon: Clock, wert: (p) => (p.sekunden ? dauer(p.sekunden) : null) },
    },
    sekunden: {
      name: t.beliebt.nach.sekunden,
      Icon: Clock,
      wert: (p) => dauer(p.sekunden),
      lang: (p) => `${dauer(p.sekunden)}${p.plays ? `, ${t.gemein.wiedergaben(p.plays)}` : ""}`,
      zweit: { Icon: Play, wert: (p) => (p.plays ? f.zahl(p.plays) : null) },
    },
  };
};

/** Meistgeschaut in 30 Tagen, ohne Namen, umschaltbar nach Personen, Wiedergaben und Spielzeit. Poster öffnen den Titel in Plex. */
export function BeliebtKarte({ listen }: { listen: BeliebtListen }) {
  const { t, f } = useSprache();
  const NACH = spalten(t, f);
  const da = (Object.keys(NACH) as BeliebtNach[]).filter((k) => listen[k].length);
  const [nach, setNach] = useState<BeliebtNach>(da[0]);
  const { Icon, wert, lang, zweit } = NACH[nach];
  return (
    <div className="card">
      <div className="pophead">
        <h3>
          {t.beliebt.titel} <span>{t.beliebt.zeitraum}</span>
        </h3>
        {da.length > 1 && (
          <div className="tabs3" role="group" aria-label={t.beliebt.sortiertNach}>
            {da.map((k) => (
              <button key={k} aria-pressed={k === nach} onClick={() => setNach(k)}>
                {NACH[k].name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pops">
        {listen[nach].map((p) => (
          <a className="pp" key={p.href} href={p.href} target="_blank" rel="noopener" aria-label={t.beliebt.ansehen(p.titel, lang(p))}>
            <span>
              {/* eslint-disable-next-line @next/next/no-img-element -- Poster über den eigenen Proxy */}
              <img src={p.poster} alt="" width={300} height={450} loading="lazy" decoding="async" />
            </span>
            <b>{p.titel}</b>
            <small>
              <span className="pp-wert">
                <Icon aria-hidden />
                {wert(p)}
              </span>
              {zweit && zweit.wert(p) && (
                <span className="pp-zweit" data-mal={nach === "sekunden" ? "" : undefined}>
                  <zweit.Icon aria-hidden />
                  {zweit.wert(p)}
                </span>
              )}
            </small>
          </a>
        ))}
      </div>
    </div>
  );
}
