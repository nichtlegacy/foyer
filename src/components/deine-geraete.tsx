"use client";

import { ArrowRight, CircleCheck, RefreshCw, TriangleAlert, Wrench, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import type { Texte } from "@/i18n";
import { MARKEN } from "@/lib/marken";
import type { GeraetNutzung } from "@/lib/typen";
import { Plate } from "./plate";

/** Ton umgewandelt geht vor Bild umgewandelt (häufiger und mit klarer Abhilfe). Bild nur, wenn es nicht an einzelnen Dateien liegt. */
function zustand(d: GeraetNutzung, t: Texte): ["warn" | "ok", string] {
  if (d.tonOriginal < d.plays) return ["warn", t.deineGeraete.tonUmgewandelt];
  if (d.bildOriginal < d.plays * 0.9) return ["warn", t.deineGeraete.bildUmgewandelt];
  return ["ok", t.deineGeraete.original];
}

/** Erklärung je Lage; nur belegte Ursachen (Tautulli: Entscheidung je Strom). */
function tipp(d: GeraetNutzung, t: Texte): string {
  const browser = ["chrome", "edge", "firefox", "safari"].includes(d.marke);
  if (d.tonOriginal < d.plays && browser) return t.deineGeraete.tippBrowserTon;
  if (d.tonOriginal < d.plays) return t.deineGeraete.tippTon;
  if (d.bildOriginal < d.plays * 0.9) return t.deineGeraete.tippBild;
  if (d.bildUmgewandeltBei.length) return t.deineGeraete.tippNurDateien(d.bildUmgewandeltBei.join(", "));
  return t.deineGeraete.tippNichtsZuTun;
}

function Kette({ k, v }: { k: string; v: [string, string, boolean] }) {
  const { t } = useSprache();
  const [a, b, same] = v;
  return (
    <>
      <span className="ck">{k}</span>
      <span className="cv">{a}</span>
      <span className={`cl ${same ? "same" : "conv"}`}>
        <em>
          {same ? <ArrowRight aria-hidden /> : <RefreshCw aria-hidden />}
          <span>{same ? t.deineGeraete.unveraendert : t.deineGeraete.umgewandelt}</span>
        </em>
      </span>
      <span className={`cv out${same ? "" : " conv"}`}>
        {b}
        {same ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}
      </span>
    </>
  );
}

/** Geräte mit wenigen Wiedergaben (einmal ausprobiert) fallen weg, solange es Geräte mit mehr gibt */
const MIN_PLAYS = 6;

/** Deine Geräte: rechts die Geräte der letzten 90 Tage, links der Signalweg des gewählten Geräts (Bild und Ton getrennt). */
export function DeineGeraete({ geraete }: { geraete: GeraetNutzung[] }) {
  const { t, f } = useSprache();
  const n = f.zahl;
  const viel = geraete.filter((g) => g.plays >= MIN_PLAYS);
  const list = [...(viel.length ? viel : geraete)].sort((a, b) => Number(zustand(b, t)[0] === "warn") - Number(zustand(a, t)[0] === "warn") || b.plays - a.plays);
  const [i, setI] = useState(0);
  if (!list.length) return null;
  const d = list[i];
  const [st, lb] = zustand(d, t);
  const m = MARKEN[d.marke];
  const seq = d.seq;
  const arten = ([["o", t.deineGeraete.artOriginal], ["a", t.deineGeraete.artTon], ["v", t.deineGeraete.artBild]] as const).filter(([c]) => seq.includes(c));
  const handeln = st === "warn" && m.anleitung;

  return (
    <div className="devs">
      <div className="dv-main" id="dvMain" role="tabpanel" aria-labelledby={`dv-${d.id}`} key={d.id}>
        <header className="dv-head">
          <Plate plate={m.plate} />
          <div>
            <h3>{d.name}</h3>
            <p>
              {t.deineGeraete.inDe90(d.app, t.gemein.wiedergaben(d.plays))}
            </p>
          </div>
          <span className={`verdict ${st}`}>
            {st === "ok" ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
            {lb}
          </span>
        </header>
        {d.beispiel?.titel && (
          <p className="ch-cap">
            {t.deineGeraete.zuletztGeschaut}<b>{d.beispiel.titel.replace(" - ", " – ")}</b>
          </p>
        )}
        {d.beispiel && (
          <div className="chain">
            <span />
            <span className="ch-h">{t.deineGeraete.inDerDatei}</span>
            <span />
            <span className="ch-h">{t.deineGeraete.beiDir}</span>
            <Kette k={t.deineGeraete.bild} v={d.beispiel.bild} />
            <Kette k={t.deineGeraete.ton} v={d.beispiel.ton} />
          </div>
        )}
        <div className="seq">
          <div className="seq-h">
            <span>
              {seq.length === d.plays ? t.deineGeraete.alle(seq.length) : t.deineGeraete.letzte(seq.length)}
            </span>
            <span>
              {t.deineGeraete.bildTonOriginal(d.bildOriginal, d.tonOriginal, d.plays)}
            </span>
          </div>
          <div className="sq" role="img" aria-label={t.deineGeraete.bildTonOriginalLesen(d.bildOriginal, d.tonOriginal, d.plays)}>
            {[...seq].reverse().map((c, j) => (
              <i key={j} className={c} />
            ))}
          </div>
          <div className="sq-leg">
            {arten.map(([c, text]) => (
              <span key={c}>
                <i className={c} />
                {text}
              </span>
            ))}
          </div>
        </div>
        <div className="dv-fix">
          <p>{tipp(d, t)}</p>
          {handeln && (
            <Link className="btn primary" href={`/geraete/${m.anleitung}`}>
              <Wrench aria-hidden />
              {t.deineGeraete.sostellstDuUm}
            </Link>
          )}
        </div>
      </div>
      <div
        className="dv-list"
        role="tablist"
        aria-label={t.deineGeraete.titel}
        aria-orientation="vertical"
        onKeyDown={(e) => {
          const s = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
          if (!s) return;
          e.preventDefault();
          const j = (i + s + list.length) % list.length;
          setI(j);
          (e.currentTarget.children[j] as HTMLElement).focus();
        }}
      >
        {list.map((g, j) => {
          const [gs, gl] = zustand(g, t);
          return (
            <button key={g.id} className="dv" role="tab" id={`dv-${g.id}`} aria-controls="dvMain" aria-selected={j === i} tabIndex={j === i ? 0 : -1} onClick={() => setI(j)}>
              <Plate plate={MARKEN[g.marke].plate} />
              <span className="t">
                <b>{g.name}</b>
                <small className={gs}>
                  {gs === "ok" ? <CircleCheck aria-hidden /> : <TriangleAlert aria-hidden />}
                  {gl}
                </small>
              </span>
              <span className="n">
                <b>{n(g.plays)}</b>
                {t.gemein.wiedergabeWort(g.plays)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
