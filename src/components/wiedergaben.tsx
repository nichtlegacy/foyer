"use client";

import { useSprache } from "@/components/sprache-kontext";
import type { Wiedergaben } from "@/lib/typen";
import { useBarTip } from "./tip";

/** Wiedergaben des Servers in 30 Tagen; angemeldet ist der eigene Anteil unten in Amber. */
export function WiedergabenKarte({ w }: { w: Wiedergaben }) {
  const { t, f } = useSprache();
  const n = f.zahl;
  const tag = (d: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => f.datum(d, { timeZone: "UTC", ...o });
  const { wrap, tip, k, pos, handlers } = useBarTip<HTMLDivElement, HTMLDivElement>(".chart i");
  const sum = w.gesamt.reduce((a, b) => a + b, 0);
  const max = Math.max(...w.gesamt, 1);
  const top = Math.ceil(max / 10) * 10;
  const du = w.du?.reduce((a, b) => a + b, 0);
  // Eigener Anteil in ganzen Prozent, leise unter der Zahl
  const anteil = du !== undefined && sum ? Math.round((du / sum) * 100) : 0;
  return (
    <div className="card">
      <div className="playhead">
        <div>
          <h3>{t.wiedergaben.titel}</h3>
          <div className="fig">
            <b>{n(sum)}</b>
            <span>{t.wiedergaben.imSchnitt(Math.round(sum / w.gesamt.length))}</span>
          </div>
        </div>
        {du !== undefined && (
          <dl className="split">
            <div className="you">
              <dt>
                <i />
                {t.gemein.du}
              </dt>
              <dd>
                <b>{n(du)}</b>
                <span>{t.wiedergaben.anteil(anteil)}</span>
              </dd>
            </div>
            <div>
              <dt>
                <i />
                {t.wiedergaben.alleAnderen}
              </dt>
              <dd>
                <b>{n(sum - du)}</b>
              </dd>
            </div>
          </dl>
        )}
      </div>
      <div className="chartwrap" ref={wrap} {...handlers}>
        <div className="grid">
          {[top, top / 2, 0].map((v) => (
            <span key={v}>{v}</span>
          ))}
        </div>
        <div className="chart" role="img" aria-label={t.wiedergaben.diagramm(sum, du, max)}>
          {w.gesamt.map((v, i) => (
            <i key={w.tage[i]} className={i === k ? "on" : undefined}>
              <b style={{ height: `${+Math.max(2, (v / top) * 100).toFixed(2)}%` }}>{w.du?.[i] ? <s style={{ height: `${+((w.du[i] / v) * 100).toFixed(2)}%` }} /> : null}</b>
            </i>
          ))}
        </div>
        <div className={`tip${k !== null ? " on" : ""}`} ref={tip} role="tooltip" style={{ left: pos.left, top: pos.top }}>
          {k !== null && (
            <>
              <b>{t.gemein.wiedergaben(w.gesamt[k])}</b>
              <span>{tag(w.tage[k], { weekday: "short", day: "numeric", month: "short" })}</span>
              {w.du && (
                <span className="you">
                  {t.wiedergaben.davonDu}<em>{w.du[k]}</em>
                </span>
              )}
              <span>
                {t.wiedergaben.serien}<em>{w.serien[k]}</em>
              </span>
              <span>
                {t.wiedergaben.filme}<em>{w.filme[k]}</em>
              </span>
            </>
          )}
        </div>
      </div>
      <div className="axis">
        <span>{tag(w.tage[0])}</span>
        <span>{t.wiedergaben.heute}</span>
      </div>
    </div>
  );
}
