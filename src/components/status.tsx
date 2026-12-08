"use client";

import { ArrowUpRight, Server } from "lucide-react";
import { useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import { bekanntesZeichen, gesamtLage } from "@/lib/status";
import type { Dienst, Fenster, Status } from "@/lib/typen";
import { useInstanz } from "./instanz-kontext";
import { useBarTip } from "./tip";

const FENSTER: Fenster[] = ["24h", "7d", "30d"];
const stufe = (v: number) => (v >= 99.95 ? "" : v >= 99 ? "mid" : v >= 90 ? "warn" : "down");

/** Farbige Dienst-Symbole aus dashboard-icons (homarr-labs, Apache-2.0; Marken bei den Herstellern), lokal unter public/marken/dienste/; ohne (bekanntes) `zeichen` ein neutrales Symbol */
function Zeichen({ z }: { z: Dienst["zeichen"] }) {
  // eslint-disable-next-line @next/next/no-img-element -- kleines SVG aus public/, kein Bildoptimierer nötig
  return bekanntesZeichen(z) ? <img src={`/marken/dienste/${z}.svg`} alt="" width={32} height={32} /> : <Server className="neutral" aria-hidden />;
}

function Zeile({ d, w, voll, links }: { d: Dienst; w: Fenster; voll: boolean; links: boolean }) {
  const { t, f: format } = useSprache();
  const WIN = t.status.zeitraeume;
  const pct = (p: number) => format.zahl(p, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %";
  // Ohne Messung für diesen Monitor (`fenster` null): leere Leiste und „Keine Messung“ statt Zahlen
  const f = d.fenster?.[w];
  const { wrap, tip, k, pos, handlers } = useBarTip<HTMLDivElement, HTMLDivElement>("i");
  const n = f?.bars.length ?? 0;
  const ago = k === null ? 0 : n - 1 - k;
  return (
    <div className="svc">
      <div className="who">
        <span className="si">
          <Zeichen z={d.zeichen} />
        </span>
        <div>
          {links && d.url ? (
            <a href={d.url} target="_blank" rel="noopener">
              {d.name}
              <ArrowUpRight aria-hidden />
            </a>
          ) : (
            <b>{d.name}</b>
          )}
          <small>{d.beschreibung}</small>
        </div>
      </div>
      <div className="beats" ref={wrap} {...(f ? handlers : {})} role="img" aria-label={f ? t.status.messung(d.name, pct(f.pct), WIN[w].kurz) : t.status.ohneMessung(d.name)}>
        {f?.bars.map((v, i) => (
          <i key={i} className={`${stufe(v)}${i === k ? " on" : ""}`} />
        ))}
      </div>
      {voll && d.fenster ? (
        <span className="pct3">
          {FENSTER.map((x) => (
            <span key={x} className={`pct${x === w ? " on" : ""}`}>
              {pct(d.fenster![x].pct)}
              <small>{WIN[x].kurz}</small>
            </span>
          ))}
        </span>
      ) : (
        <span className="pct">
          {f ? pct(f.pct) : t.status.keineMessung}
          {f && <small>{WIN[w].kurz}</small>}
        </span>
      )}
      <div className={`tip${f && k !== null ? " on" : ""}`} ref={tip} role="tooltip" style={{ left: pos.left, top: pos.top }}>
        {f && k !== null && (
          <>
            <b>{pct(f.bars[k])}</b>
            <span>{ago === 0 ? (w === "24h" ? t.status.letzteStunde : t.status.heute) : ago === 1 && w !== "24h" ? t.status.gestern : WIN[w].vor(ago)}</span>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Status aus Uptime Kuma mit Zeitraum-Schalter. Zellen gleich hoch, Ausschläge nur farbig: Dellen amber, Ausfälle rot.
 * `ausfuehrlich` (Verwaltung): alle drei Zeiträume als Prozent nebeneinander, Start bei 30 Tagen.
 */
export function StatusKarte({ status, vorMin, ausfuehrlich = false, links = true }: { status: Status; vorMin: number; ausfuehrlich?: boolean; /** Links zu den Diensten, nur angemeldet */ links?: boolean }) {
  const [w, setW] = useState<Fenster>(ausfuehrlich ? "30d" : "24h");
  const { status: statusseite } = useInstanz();
  const { t } = useSprache();
  const WIN = t.status.zeitraeume;
  // Welche Dienste hier stehen, bestimmt allein `kuma.dienste` in foyer.yaml
  const dienste = status.dienste;
  const lage = gesamtLage(dienste, t);
  return (
    <div className={ausfuehrlich ? "status voll" : "status"}>
      <div className="st-head">
        <span className="big" style={lage.art === "up" ? undefined : { background: lage.art === "down" ? "var(--neg)" : "var(--warn)" }} />
        <a className="st-link" {...(statusseite ? { href: statusseite, target: "_blank", rel: "noopener" } : {})}>
          <b>{lage.satz}</b>
          {statusseite && <ArrowUpRight aria-hidden />}
        </a>
        <span className="when">{t.status.geprueft(t.gemein.vorMinuten(vorMin))}</span>
        <div className="tabs3" role="group" aria-label={t.status.zeitraum}>
          {FENSTER.map((f) => (
            <button key={f} aria-pressed={f === w} onClick={() => setW(f)}>
              {WIN[f].kurz}
            </button>
          ))}
        </div>
      </div>
      {dienste.map((d) => (
        <Zeile key={d.id} d={d} w={w} voll={ausfuehrlich} links={links} />
      ))}
      <div className="st-foot">
        <span>{WIN[w].davor}</span>
        <span>{t.status.jetzt}</span>
      </div>
    </div>
  );
}
