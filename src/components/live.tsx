"use client";

import { ArrowDown, Film, Tv } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useInstanz } from "@/components/instanz-kontext";
import { useSprache } from "@/components/sprache-kontext";
import { Plate } from "@/components/plate";
import { MARKEN } from "@/lib/marken";
import { liveNachAntwort } from "@/lib/live";
import type { Live as LiveDaten, LiveStream } from "@/lib/typen";
import css from "./live.module.css";

const NEU_LADEN_MS = 30_000;

const zeit = (ms: number) => {
  const t = Math.max(0, Math.round(ms / 1000));
  const [h, m, s] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

/** Bild über dem Platzhalter; fehlt es (z. B. gelöscht), bleibt die Fläche */
function Bild({ src, className }: { src: string | null; className: string }) {
  const [weg, setWeg] = useState(false);
  if (!src || weg) return null;
  // eslint-disable-next-line @next/next/no-img-element -- über den eigenen Bild-Proxy
  return <img className={className} src={src} alt="" loading="lazy" decoding="async" onError={() => setWeg(true)} />;
}

function Bildschirm({ x, vergangen }: { x: LiveStream; vergangen: number }) {
  const { t } = useSprache();
  const pos = x.position === null ? null : x.pausiert ? x.position : Math.min(x.dauer ?? Infinity, x.position + vergangen);
  const anteil = pos !== null && x.dauer ? Math.min(100, (pos / x.dauer) * 100) : null;
  const Icon = x.serie ? Tv : Film;
  return (
    <li className={css.schirm} data-du={x.du ? "" : undefined} data-pause={x.pausiert ? "" : undefined}>
      <Bild src={x.hintergrund} className={css.hinter} />
      <div className={css.inhalt}>
        <span className={css.poster} aria-hidden>
          <Icon />
          <Bild src={x.poster} className={css.posterBild} />
        </span>
        <div className={css.was}>
          <b>
            {x.serie || x.titel}
            {x.du && <span className={css.du}>{t.gemein.du}</span>}
          </b>
          <small>{[x.zusatz, x.serie ? x.titel : ""].filter(Boolean).join(" · ")}</small>
        </div>
      </div>
      <div className={css.fuss}>
        <span className={css.geraet}>
          <Plate plate={MARKEN[x.marke].plate} scale={0.5} className={css.plate} />
          {x.geraet}
        </span>
        <span className={css.technik}>
          {x.aufloesung}
          {x.hdr && " · HDR"}
          {x.du && !x.original ? (
            // eigener umgewandelter Stream: der Hinweis führt zu „Deine Geräte“ mit dem Grund
            <a className={`${css.art} ${css.warum}`} data-um="" href="#geraete" aria-label={t.live.warumUmgewandelt}>
              {t.live.umgewandelt}
              <ArrowDown aria-hidden />
            </a>
          ) : (
            <span className={css.art} data-um={x.original ? undefined : ""}>
              {x.original ? t.live.original : t.live.umgewandelt}
            </span>
          )}
        </span>
      </div>
      <div className={css.zeit}>
        <span>{x.pausiert ? t.live.pausiert : pos !== null ? zeit(pos) : ""}</span>
        <span>{x.dauer ? zeit(x.dauer) : ""}</span>
      </div>
      {anteil !== null && (
        <span className={css.leiste} role="progressbar" aria-valuenow={Math.round(anteil)} aria-valuemin={0} aria-valuemax={100} aria-label={t.live.prozent(x.serie || x.titel, Math.round(anteil))}>
          <i style={{ width: `${+anteil.toFixed(2)}%` }} />
        </span>
      )}
    </li>
  );
}

/**
 * „Gerade auf <Name>“: laufende Streams als kleine Bildschirme, ohne Namen. Lädt alle 30 s nach, solange der Tab sichtbar ist,
 * und zählt die Zeit laufender Streams jede Sekunde weiter (die Abfrage selbst ist bis zu 30 s alt).
 */
export function Live({ start }: { start: LiveDaten }) {
  const { name } = useInstanz();
  const { t } = useSprache();
  const [d, setD] = useState(start);
  // Zeit seit der letzten Antwort; bis zur Hydrierung 0, damit Server und Browser dasselbe zeigen
  const empfangen = useRef(0);
  const [vergangen, setVergangen] = useState(0);

  // Nachladen alle 30 s, nur bei sichtbarem Tab; beim Zurückkehren sofort
  useEffect(() => {
    empfangen.current = Date.now();
    let ab = true;
    let lauf = 0;
    const laden = async () => {
      if (document.visibilityState !== "visible") return;
      // Nur die Antwort des jüngsten Abrufs zählt: eine verspätete ältere stellt nichts wieder her
      const nr = ++lauf;
      // Ohne frische Liste (Quelle nicht auswertbar, Fehler, offline) leer statt des alten Stands (src/lib/live.ts)
      let antwort: unknown = null;
      try {
        // Mit Zeitlimit: ein hängender Abruf zählt wie keine Antwort
        const r = await fetch("/api/live", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (r.ok) antwort = await r.json();
      } catch {}
      if (!ab || nr !== lauf) return;
      empfangen.current = Date.now();
      setD(liveNachAntwort(antwort, empfangen.current));
      setVergangen(0);
    };
    const neu = setInterval(laden, NEU_LADEN_MS);
    document.addEventListener("visibilitychange", laden);
    return () => {
      ab = false;
      clearInterval(neu);
      document.removeEventListener("visibilitychange", laden);
    };
  }, []);

  // Sekundentakt nur, solange etwas läuft und der Tab sichtbar ist (sonst rendert die Karte für nichts neu)
  const laeuft = d.streams.some((x) => !x.pausiert);
  useEffect(() => {
    if (!laeuft) return;
    const takt = setInterval(() => {
      if (document.visibilityState === "visible") setVergangen(Date.now() - empfangen.current);
    }, 1000);
    return () => clearInterval(takt);
  }, [laeuft]);

  // Merkt sich, wie viele Bildschirme es waren (-1: Abschnitt ausgeblendet): der Platzhalter der Startseite
  // (skelette.tsx → LiveSkelett) reserviert beim nächsten Besuch dieselbe Höhe
  const anzahl = d.streams.length;
  const merken = anzahl || -1;
  useEffect(() => {
    document.cookie = `foyer-live=${merken}; path=/; max-age=86400; samesite=lax`;
  }, [merken]);

  // Läuft nichts, fehlt der Abschnitt; das Nachladen läuft weiter und blendet ihn ein, sobald etwas startet
  if (!anzahl) return null;
  return (
    <section className="sec" id="live">
      <div className="sec-head">
        <h2>{t.live.titel(name)}</h2>
        <span className={css.status} data-an="" aria-live="polite">
          <i aria-hidden />
          {t.live.streamLaeuft(anzahl)}
        </span>
      </div>
      <ul className={css.reihe}>
        {d.streams.map((x) => (
          <Bildschirm key={x.id} x={x} vergangen={vergangen} />
        ))}
      </ul>
    </section>
  );
}
