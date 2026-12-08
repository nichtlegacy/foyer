import { ArrowUpRight, Download, LogIn } from "lucide-react";
import Link from "next/link";
import { BetreiberHinweis } from "@/components/betreiber-hinweis";
import type { BibliothekInfo } from "@/lib/bibliotheken";
import type { Bibliothek, Regal, RegalTitel } from "@/lib/typen";
import { seerrLink } from "@/server/links";
import { sprache } from "@/server/sprache";
import css from "./bibliothek.module.css";

function Neu7({ z }: { z: Bibliothek }) {
  const { t, f } = sprache();
  // Tautulli zählt bei manchen Bibliotheken mehr neue Folgen als vorhanden: dann nichts anzeigen
  if (!(z.neu7 > 0 && (z.typ !== "show" || !z.folgen || z.neu7 < z.folgen))) return null;
  const was = z.typ === "movie" ? t.bibliothek.neuerFilm(z.neu7) : z.typ === "show" ? t.bibliothek.neueFolge(z.neu7) : t.bibliothek.neueTitel;
  return (
    <span className={css.neu}>
      +{f.zahl(z.neu7)} {was} <small>{t.bibliothek.in7Tagen}</small>
    </span>
  );
}

/** Poster führt zum Titel in Plex */
function Poster({ x, quadrat }: { x: RegalTitel; quadrat: boolean }) {
  return (
    <li data-quadrat={quadrat ? "" : undefined}>
      <a href={x.href} target="_blank" rel="noopener" aria-label={sprache().t.bibliothek.ansehen(x.titel)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Poster kommt über den eigenen Bild-Proxy */}
        <img src={x.poster} alt="" width={300} height={quadrat ? 300 : 450} loading="lazy" decoding="async" />
      </a>
    </li>
  );
}

/**
 * Ein Regal: Name, Anzahl und Erklärung, daneben die zuletzt hinzugefügten Titel. Ohne `z` (ausgeloggt oder
 * Quelle nicht erreichbar) bleibt es bei Text und Qualität, ohne Zahlen und ohne Bilder.
 */
export function Karte({ b, z, titel }: { b: BibliothekInfo; z?: Bibliothek & { href?: string }; titel?: RegalTitel[] }) {
  const { t, f } = sprache();
  const eineArt = z?.typ ?? b.typ;
  const einheit = eineArt === "movie" ? t.bibliothek.film(z?.anzahl) : eineArt === "show" ? t.bibliothek.serie(z?.anzahl) : t.bibliothek.kuenstler;
  const unter = z?.folgen ? (eineArt === "artist" ? t.gemein.titel(z.folgen) : t.gemein.folgen(z.folgen)) : null;
  return (
    <article className={css.karte} data-bild={titel?.length ? "" : undefined}>
      <div className={css.kopf}>
        <div className={css.zeile}>
          <h3>
            {z?.href ? (
              <a href={z.href} target="_blank" rel="noopener" className={css.name} aria-label={t.bibliothek.oeffnen(b.name)}>
                {b.name}
                <ArrowUpRight aria-hidden />
              </a>
            ) : (
              b.name
            )}
          </h3>
          {z && <Neu7 z={z} />}
        </div>
        {z && (
          <p className={css.anzahl}>
            <span>
              <b>{f.zahl(z.anzahl)}</b> {einheit}
              {unter && <> · {unter}</>}
            </span>
          </p>
        )}
        {b.text && <p className={css.text}>{b.text}</p>}
      </div>
      {titel?.length ? (
        <ul className={css.reihe} data-quadrat={z?.typ === "artist" ? "" : undefined} aria-label={t.bibliothek.zuletztIn(b.name)}>
          {titel.map((x) => (
            <Poster key={x.ratingKey} x={x} quadrat={z?.typ === "artist"} />
          ))}
        </ul>
      ) : null}
    </article>
  );
}

/** Der Weg eines Wunsches als Kette: du, automatisch, fertig. Keine Zeiten und keine Regeln einer Instanz (Sprache, Auflösung), nur das, was für jeden Server gilt. */
export function Wunsch({ schmal }: { schmal?: boolean }) {
  const seerr = seerrLink();
  const w = sprache().t.bibliothek.wunsch;
  return (
    <>
    <div className={css.wunsch} data-schmal={schmal ? "" : undefined}>
      <ol className={css.kette}>
        <li>
          {/* eslint-disable-next-line @next/next/no-img-element -- kleines SVG-Logo */}
          <img className={css.knoten} src="/marken/seerr.svg" alt="" width={32} height={32} />
          <h3>{w.abschicken}</h3>
          <p>
            {w.suchDen}
            {seerr ? (
              <a href={seerr} target="_blank" rel="noopener">
                Seerr
              </a>
            ) : (
              "Seerr"
            )}
            {w.nachSeerr}
          </p>
        </li>
        <li>
          <span className={css.knoten}>
            <Download aria-hidden />
          </span>
          <h3>{w.hintergrund}</h3>
          <p>{w.hintergrundText}</p>
        </li>
        <li>
          <span className={css.knoten} data-plex="">
            {/* eslint-disable-next-line @next/next/no-img-element -- kleines SVG-Logo */}
            <img src="/marken/plex.svg" alt="" width={11} height={16} />
          </span>
          <h3>{w.inPlex}</h3>
          <p>{w.inPlexText}</p>
        </li>
      </ol>
    </div>
    {/* Eigene Wunsch-Regeln des Betreibers, auf /bibliothek und im Onboarding-Schritt „Wünsche“ */}
    <BetreiberHinweis ort="wuensche" />
    </>
  );
}

/** Sekunden je Poster und Spalte (rund 10 px/s, leicht unterschiedlich) und Startversatz als Anteil einer Runde */
const SEK_PRO_POSTER = [23, 26, 21, 24];
const VERSATZ = [0, 0.35, 0.6, 0.2];

/** Angemeldet: Poster der frischesten Titel in vier Spalten, die langsam auf und ab laufen (immer aus Bibliotheken der Person) */
export function Wand({ regale }: { regale: Regal[] }) {
  const reihen = regale.filter((r) => r.typ !== "artist" && r.titel.length).slice(0, 4);
  const poster: RegalTitel[] = [];
  for (let i = 0; poster.length < 16 && i < 6; i++) for (const r of reihen) if (r.titel[i] && poster.length < 16) poster.push(r.titel[i]);
  if (!poster.length) return null;
  const spalten = [0, 1, 2, 3].map((c) => poster.filter((_, i) => i % 4 === c)).filter((sp) => sp.length);
  return (
    <div className={css.wand} aria-hidden="true">
      <div className={css.spalten}>
        {spalten.map((sp, c) => (
          // Liste doppelt, damit die Schleife nahtlos ist; jede Spalte mit eigener Richtung und Dauer
          <ul key={c} data-ab={c % 2 ? "" : undefined} style={{ animationDuration: `${sp.length * SEK_PRO_POSTER[c]}s`, animationDelay: `-${sp.length * SEK_PRO_POSTER[c] * VERSATZ[c]}s` }}>
            {[...sp, ...sp].map((t, i) => (
              <li key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Poster kommt über den eigenen Bild-Proxy */}
                <img src={t.poster} alt="" width={300} height={450} decoding="async" />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/** Kopfzahlen; Filme und Serien ohne Doppelte, wenn bekannt, sonst die Summe der Bibliotheken */
export function Zahlen({ regale, ohneDoppelte }: { regale: Regal[]; ohneDoppelte?: { filme: number; serien: number; anime?: number } }) {
  const { t, f } = sprache();
  const n = f.zahl;
  const summe = (typ: Regal["typ"]) => regale.filter((r) => r.typ === typ).reduce((a, r) => a + r.anzahl, 0);
  const filme = ohneDoppelte?.filme ?? summe("movie");
  const serien = ohneDoppelte?.serien ?? summe("show");
  return (
    <dl className={css.zahlen}>
      <div>
        <dt>{t.bibliothek.zahlen.bibliotheken}</dt>
        <dd>{n(regale.length)}</dd>
      </div>
      {filme > 0 && (
        <div>
          <dt>{t.bibliothek.zahlen.filme}</dt>
          <dd>{n(filme)}</dd>
        </div>
      )}
      {serien > 0 && (
        <div>
          <dt>{t.bibliothek.zahlen.serien}</dt>
          <dd>{n(serien)}</dd>
        </div>
      )}
      {!!ohneDoppelte?.anime && (
        <div>
          <dt>{t.bibliothek.zahlen.anime}</dt>
          <dd>{n(ohneDoppelte.anime)}</dd>
        </div>
      )}
    </dl>
  );
}

export function Anmelden() {
  const { t } = sprache();
  return (
    <div className={css.anmelden}>
      <Link className="btn primary" href="/login?next=/bibliothek">
        <LogIn aria-hidden />
        {t.konto.anmeldenLang}
      </Link>
      <p>{t.bibliothek.anmelden}</p>
    </div>
  );
}

/** Ladeplatzhalter in Form des Hero-Zahlenblocks: Bibliotheken, Filme, Serien und, mit Anime-Bibliothek, Anime (`anime`: die Person hat eine Anime-Bibliothek) */
export function ZahlenSkelett({ anime = false }: { anime?: boolean }) {
  return (
    <div className={css.zahlen} aria-busy="true" aria-label={sprache().t.bibliothek.zahlenLaden}>
      {Array.from({ length: anime ? 4 : 3 }, (_, i) => (
        <div key={i}>
          <span className={`sk ${css.skDt}`} />
          <span className={`sk ${css.skDd}`} />
        </div>
      ))}
    </div>
  );
}

export function WandSkelett() {
  return (
    <div className={css.wand} aria-hidden="true">
      <div className={css.spalten}>
        {[0, 1, 2, 3].map((c) => (
          <ul key={c}>
            {[0, 1, 2].map((i) => (
              <li key={i} className="sk" />
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/** Ladeplatzhalter in Form der Regale: Name und Text sind fest und stehen schon da, nur Anzahl und Poster fehlen (gleiche Höhe wie `Karte`) */
export function RegaleSkelett({ infos }: { infos: BibliothekInfo[] }) {
  return (
    <div className={css.liste} aria-busy="true" aria-label={sprache().t.bibliothek.laedt}>
      {infos.map((b) => (
        <article className={css.karte} data-bild="" key={b.id}>
          <div className={css.kopf}>
            <div className={css.zeile}>
              <h3>{b.name}</h3>
            </div>
            <p className={css.anzahl}>
              <span className="sk" style={{ width: 120, height: 28 }} />
            </p>
            {b.text && <p className={css.text}>{b.text}</p>}
          </div>
          <ul className={css.reihe} data-quadrat={b.typ === "artist" ? "" : undefined}>
            {Array.from({ length: 6 }, (_, j) => (
              <li key={j} className="sk" />
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
