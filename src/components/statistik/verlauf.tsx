"use client";

import { useSprache } from "@/components/sprache-kontext";
import type { VerlaufPunkt } from "@/lib/typen";
import { dauerText } from "@/server/format";
import { useBarTip } from "../tip";

/** Obergrenze der Achse: 2, 4, 6, 8 oder 10 mal Zehnerpotenz, damit die halbe Höhe eine ganze Zahl bleibt */
export const achsenMax = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return ([2, 4, 6, 8, 10].map((m) => m * p).find((v) => v >= max) ?? max);
};

/** Wiedergaben je Tag (30) oder je Monat (365). Der stärkste Balken ist gelb, alle anderen neutral. */
export function Verlauf({ punkte, monate }: { punkte: VerlaufPunkt[]; monate: boolean }) {
  const { t, f } = useSprache();
  const n = f.zahl;
  const tag = (iso: string, o: Intl.DateTimeFormatOptions) => f.datum(`${iso}T12:00:00Z`, { timeZone: "UTC", ...o });
  const { wrap, tip, k, pos, handlers } = useBarTip<HTMLDivElement, HTMLDivElement>(".chart i");
  const max = Math.max(...punkte.map((p) => p.plays), 0);
  const top = achsenMax(max);
  const spitze = max > 0 ? punkte.findIndex((p) => p.plays === max) : -1;
  const summe = punkte.reduce((a, p) => a + p.plays, 0);
  const name = (p: VerlaufPunkt) => (monate ? tag(p.von, { month: "long", year: "numeric" }) : tag(p.von, { weekday: "short", day: "numeric", month: "short" }));
  const hinweis = (p: VerlaufPunkt) => (p.teil === "anfang" ? t.statistik.verlauf.ab(tag(p.von, { day: "numeric", month: "numeric" })) : p.teil === "ende" ? t.statistik.verlauf.bisHeute : null);
  const sel = k !== null ? punkte[k] : null;
  return (
    <>
      <div className="chartwrap" ref={wrap} {...handlers}>
        <div className="grid">
          {[top, top / 2, 0].map((v) => (
            <span key={v}>{v}</span>
          ))}
        </div>
        <div className="chart" role="img" aria-label={t.statistik.verlauf.diagramm(monate, summe, max, max ? name(punkte[spitze]) : "")}>
          {punkte.map((p, i) => (
            <i key={p.von} className={`${i === k ? "on" : ""}${i === spitze ? " spitze" : ""}`.trim() || undefined}>
              <b style={{ height: `${+Math.max(p.plays ? 2 : 0, (p.plays / top) * 100).toFixed(2)}%` }} />
            </i>
          ))}
        </div>
        <div className={`tip${sel ? " on" : ""}`} ref={tip} role="tooltip" style={{ left: pos.left, top: pos.top }}>
          {sel && (
            <>
              <b>{t.gemein.wiedergaben(sel.plays)}</b>
              <span>{name(sel)}</span>
              {hinweis(sel) && <span>{hinweis(sel)}</span>}
              {sel.folgen > 0 && (
                <span>
                  {t.statistik.verlauf.serien}<em>{t.statistik.folgen(sel.folgen)}</em>
                </span>
              )}
              {sel.filme > 0 && (
                <span>
                  {t.statistik.verlauf.filme}<em>{n(sel.filme)}</em>
                </span>
              )}
              {sel.sekunden > 0 && (
                <span>
                  {t.statistik.verlauf.geschaut}<em>{dauerText(sel.sekunden * 1000, t)}</em>
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <div className="axis">
        <span>{monate ? tag(punkte[0].von, { month: "short", year: "numeric" }) : tag(punkte[0].von, { day: "numeric", month: "short" })}</span>
        <span>{t.statistik.verlauf.heute}</span>
      </div>
    </>
  );
}
