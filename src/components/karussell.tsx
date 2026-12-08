"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useInstanz } from "@/components/instanz-kontext";
import { useSprache } from "@/components/sprache-kontext";
import type { Format, Texte } from "@/i18n";
import type { Bewertung, Slide } from "@/lib/typen";

const TAKT = 7000;
/** Cookie mit den zuletzt gezeigten Titeln (älteste zuerst); der Server stellt sie beim nächsten Laden ans Ende */
const GESEHEN = "foyer-gesehen";

/** Logos der Anbieter (public/marken, Rotten Tomatoes und IMDb von Wikimedia Commons, TMDB von themoviedb.org) */
const MARKE: Record<string, { src: string; b: number; h: number }> = {
  "rt-true": { src: "/marken/rt-frisch.svg", b: 20, h: 20 },
  "rt-false": { src: "/marken/rt-faul.svg", b: 21, h: 20 },
  "rt-publikum-true": { src: "/marken/rt-popcorn-voll.svg", b: 15, h: 20 },
  "rt-publikum-false": { src: "/marken/rt-popcorn-umgekippt.svg", b: 26, h: 20 },
  imdb: { src: "/marken/imdb.svg", b: 38, h: 19 },
  tmdb: { src: "/marken/tmdb.svg", b: 62, h: 8 },
};
function text(x: Bewertung, t: Texte, f: Format): [string, string] {
  const zahl = (v: number) => f.zahl(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  switch (x.quelle) {
    case "rt":
      return [`${x.wert} %`, t.karussell.tomatometer(x.wert, x.positiv)];
    case "rt-publikum":
      return [`${x.wert} %`, t.karussell.popcornmeter(x.wert, x.positiv)];
    case "imdb":
      return [zahl(x.wert), t.karussell.imdb(zahl(x.wert))];
    case "tmdb":
      return [`${x.wert} %`, t.karussell.tmdb(x.wert)];
  }
}

/** Ein Anbieter je Titel: Filme Rotten Tomatoes (Kritik und Publikum), Serien IMDb */
function Bewertungen({ b }: { b: Bewertung[] }) {
  const { t, f } = useSprache();
  return b.map((x) => {
    const m = MARKE["positiv" in x ? `${x.quelle}-${x.positiv}` : x.quelle];
    const [wert, lang] = text(x, t, f);
    return (
      <span key={x.quelle} className={`bw ${x.quelle}`} title={lang}>
        {/* eslint-disable-next-line @next/next/no-img-element -- kleine SVG-Logos, feste Größe */}
        <img src={m.src} alt="" width={m.b} height={m.h} />
        <span className="sr">{lang}</span>
        <span aria-hidden>{wert}</span>
      </span>
    );
  });
}

/** Jede Runde neu gemischt; die zuletzt gezeigten 8 kommen nicht gleich wieder dran. */
function neuesDeck(n: number, zuletzt: number[]) {
  const rest = Array.from({ length: n }, (_, i) => i);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const spaet = rest.filter((i) => zuletzt.includes(i));
  const frueh = rest.filter((i) => !zuletzt.includes(i));
  return [...frueh.slice(0, 8), ...spaet, ...frueh.slice(8)];
}

/** srcset für Bilder aus dem eigenen Proxy (…?w=1280); feste Pfade (Fixtures) bleiben ohne */
const srcSet = (src: string, breiten: number[]) => (src.includes("w=") ? breiten.map((b) => `${src.replace(/w=\d+/, `w=${b}`)} ${b}w`).join(", ") : undefined);

/**
 * Neu hinzugefügt: wechselt alle 7 s von selbst, hält unter Maus, Fokus und im Hintergrund an,
 * Wischen blättert. Ohne Pfeile und Zeitleiste. Reduzierte Bewegung: kein Selbstlauf.
 * Die Reihenfolge mischt schon der Server. Geladen werden nur das gezeigte und das nächste Bild;
 * der Selbstlauf wartet, bis das nächste da ist, damit nie ein leeres Bild überblendet wird.
 */
export function Karussell({ slides }: { slides: Slide[] }) {
  const { plexWeb } = useInstanz();
  const { t } = useSprache();
  // v: Verlauf der gezeigten Indizes, p: Position darin (zurückwischen), q: als Nächstes (nie leer bei ≥ 2 Titeln)
  const [st, setSt] = useState(() => ({ v: [0], p: 0, q: slides.map((_, i) => i).slice(1) }));
  const [ok, setOk] = useState<ReadonlySet<number>>(() => new Set());
  const okRef = useRef(ok);
  const hold = useRef(false);
  const letzter = useRef(0);
  const x0 = useRef<number | null>(null);
  const aktiv = st.v[st.p];
  const naechst = st.p < st.v.length - 1 ? st.v[st.p + 1] : st.q[0];

  useEffect(() => {
    okRef.current = ok;
  }, [ok]);

  const geladen = useCallback((i: number) => setOk((s) => (s.has(i) ? s : new Set(s).add(i))), []);

  const schritt = useCallback(
    (d: 1 | -1, selbst = false) =>
      setSt((s) => {
        if (d < 0) return { ...s, p: Math.max(0, s.p - 1) };
        if (s.p < s.v.length - 1) return { ...s, p: s.p + 1 };
        if (selbst && !okRef.current.has(s.q[0])) return s;
        const rest = s.q.slice(1);
        const v = [...s.v, s.q[0]];
        return { v, p: s.p + 1, q: rest.length ? rest : neuesDeck(slides.length, v.slice(-8)) };
      }),
    [slides.length],
  );

  // Selbstlauf: alle 7 s, Pause nur bei Tastaturfokus im Karussell und im Hintergrund-Tab (nicht unter der Maus)
  useEffect(() => {
    if (slides.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    letzter.current = Date.now();
    const t = setInterval(() => {
      if (hold.current || document.hidden) return void (letzter.current = Date.now());
      if (Date.now() - letzter.current < TAKT) return;
      letzter.current = Date.now();
      schritt(1, true);
    }, 500);
    return () => clearInterval(t);
  }, [schritt, slides.length]);

  // Gezeigte Titel merken, damit der nächste Seitenaufruf mit einem anderen beginnt
  useEffect(() => {
    const key = slides[aktiv]?.ratingKey;
    if (!key) return;
    const alt = (document.cookie.match(new RegExp(`(?:^|; )${GESEHEN}=([^;]*)`))?.[1] ?? "").split(".").filter((k) => k && k !== key);
    document.cookie = `${GESEHEN}=${[...alt, key].slice(-12).join(".")}; path=/; max-age=86400; samesite=lax`;
  }, [aktiv, slides]);

  if (!slides.length) return null;
  const mitBild = new Set([...st.v, naechst]);

  return (
    <section
      className="hero"
      aria-roledescription={t.karussell.karussell}
      aria-label={t.karussell.titel}
      onFocus={(e) => (hold.current = e.target.matches(":focus-visible"))}
      onBlur={() => (hold.current = false)}
    >
      <div
        className="stage"
        onPointerDown={(e) => (x0.current = e.clientX)}
        onPointerUp={(e) => {
          if (x0.current !== null && Math.abs(e.clientX - x0.current) > 40) {
            letzter.current = Date.now();
            schritt(e.clientX < x0.current ? 1 : -1);
          }
          x0.current = null;
        }}
      >
        {slides.map((s, i) => {
          const zeigen = mitBild.has(i);
          const erstes = i === st.v[0];
          return (
            <div key={s.ratingKey} className={`slide${i === aktiv ? " on" : ""}`} role="group" aria-roledescription={t.karussell.titelRolle} aria-label={t.karussell.stelle(i + 1, slides.length, s.titel)} inert={i !== aktiv}>
              {zeigen && (
                // eslint-disable-next-line @next/next/no-img-element -- Bilder über den eigenen Proxy, Größe per CSS
                <img
                  className={[erstes && "erst", ok.has(i) && "ok"].filter(Boolean).join(" ") || undefined}
                  src={s.art}
                  srcSet={srcSet(s.art, [1280, 1920])}
                  sizes="(max-width: 820px) 100vw, 1280px"
                  width={1280}
                  height={720}
                  alt=""
                  fetchPriority={erstes ? "high" : "low"}
                  decoding="async"
                  ref={(el) => {
                    if (el?.complete && el.naturalWidth) geladen(i);
                  }}
                  onLoad={() => geladen(i)}
                />
              )}
              <div className="info">
                {zeigen ? (
                  // eslint-disable-next-line @next/next/no-img-element -- siehe oben
                  <img className="cover" src={s.poster} srcSet={srcSet(s.poster, [300, 600])} sizes="(max-width: 820px) 96px, 200px" width={200} height={300} alt={t.karussell.poster(s.titel)} />
                ) : (
                  <div className="cover" />
                )}
                <div className="txt">
                  <h2>{s.titel}</h2>
                  <p className="meta">
                    <span>{s.meta}</span>
                    {s.bewertungen?.length ? (
                      <>
                        <span aria-hidden>·</span>
                        <Bewertungen b={s.bewertungen} />
                      </>
                    ) : null}
                  </p>
                  {s.summary && <p className="sum">{s.summary}</p>}
                  <div className="acts">
                    <a className="btn primary" href={s.href ?? plexWeb} target="_blank" rel="noopener">
                      {/* Gefülltes Play wie in Plex (abgerundete Ecken), statt des Lucide-Umrisses */}
                      <svg className="play" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                      </svg>
                      {t.gemein.inPlex}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

