"use client";

import { useEffect, useRef, useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import { bereich, stufe } from "@/lib/stufen";
import css from "./statistik.module.css";

const STUNDEN = Array.from({ length: 24 }, (_, i) => i);
const uhr = (h: number) => String(h).padStart(2, "0");

/**
 * Wochentag mal Stunde: eine typische Woche aus dem ganzen Zeitraum (nach dem Vorbild der Wochenmatrix im
 * Quantified-Self-Dashboard). Vier Stufen Gelb über den Bereich 5. bis 95. Perzentil (`lib/stufen.ts`), leere Stunden
 * nur als Umriss. Darüber die Legende in Wiedergaben, beim Zeigen leuchten Tag und Stunde an den Achsen auf.
 * Tooltip wie bei den Balken: Maus folgt der Zelle, Touch bleibt bis zum Tipp daneben.
 */
export function Heatmap({ werte }: { werte: number[][] }) {
  const { t, f } = useSprache();
  const TAGE = t.statistik.heatmap.tageKurz;
  const wrap = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<{ t: number; h: number; left: number; top: number } | null>(null);
  const alle = werte.flat();
  const b = bereich(alle);
  const summe = alle.reduce((a, v) => a + v, 0);

  useEffect(() => {
    const aus = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setSel(null);
    };
    document.addEventListener("pointerdown", aus);
    return () => document.removeEventListener("pointerdown", aus);
  }, []);

  const zeige = (e: React.PointerEvent) => {
    const z = (e.target as HTMLElement).closest<HTMLElement>("[data-t]");
    const w = wrap.current;
    if (!z || !w) return;
    const r = w.getBoundingClientRect();
    const c = z.getBoundingClientRect();
    setSel({ t: Number(z.dataset.t), h: Number(z.dataset.h), left: Math.min(Math.max(c.left + c.width / 2 - r.left, 90), r.width - 90), top: c.top - r.top });
  };

  const plays = sel ? werte[sel.t][sel.h] : 0;
  return (
    <div className={css.heat} ref={wrap} onPointerMove={zeige} onPointerDown={zeige} onPointerLeave={(e) => e.pointerType === "mouse" && setSel(null)}>
      {b && (
        <div className={css.skala} aria-hidden="true">
          <span>{f.zahl(b.lo)}</span>
          {[1, 2, 3, 4].map((s) => (
            <i key={s} data-s={s} />
          ))}
          <span>{t.statistik.heatmap.skalaHoch(f.zahl(b.hi))}</span>
        </div>
      )}
      <div className={css.raster} role="img" aria-label={t.statistik.heatmap.beschreibung}>
        {werte.map((zeile, t) => (
          <div className={css.zeile} key={TAGE[t]}>
            <span className={css.tag} data-an={sel?.t === t ? "" : undefined}>
              {TAGE[t]}
            </span>
            {zeile.map((v, h) => (
              <i key={h} data-t={t} data-h={h} data-s={stufe(v, b)} data-an={sel?.t === t && sel.h === h ? "" : undefined} />
            ))}
          </div>
        ))}
        <div className={`${css.zeile} ${css.stunden}`} aria-hidden="true">
          <span className={css.tag} />
          {STUNDEN.map((h) => (
            <span key={h} data-grob={h % 6 === 0 ? "" : undefined} data-an={sel?.h === h ? "" : undefined}>
              {sel?.h === h || (h % 3 === 0 && (!sel || Math.abs(sel.h - h) > 1)) ? uhr(h) : ""}
            </span>
          ))}
        </div>
      </div>
      <div className={`tip${sel ? " on" : ""}`} role="tooltip" style={{ left: sel?.left ?? 0, top: sel?.top ?? 0 }}>
        {sel && (
          <>
            <b>{t.gemein.wiedergaben(plays)}</b>
            <span>
              {t.statistik.heatmap.zeit(t.statistik.heatmap.tageLang[sel.t], uhr(sel.h), uhr((sel.h + 1) % 24))}
            </span>
            {plays > 0 && summe > 0 && (
              <span>
                {t.statistik.heatmap.anteil}<em>{plays / summe < 0.01 ? t.statistik.heatmap.unterEinemProzent : `${Math.round((plays / summe) * 100)} %`}</em>
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
