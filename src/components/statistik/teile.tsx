import { ArrowDownRight, ArrowUpRight, Clock, Minus, Play } from "lucide-react";
import { ART } from "@/components/arten";
import { sprache } from "@/server/sprache";
import Link from "next/link";
import type { Anteil, PosterTitel, Vergleich } from "@/lib/typen";
import { MARKEN } from "@/lib/marken";
import { Plate } from "../plate";
import css from "./statistik.module.css";

const prozent = (teil: number, summe: number) => (summe ? Math.round((teil / summe) * 100) : 0);
/** „<1 %“ statt „0 %“, wenn es etwas gab */
const prozentText = (teil: number, summe: number) => (teil > 0 && prozent(teil, summe) === 0 ? sprache().t.statistik.heatmap.unterEinemProzent : `${prozent(teil, summe)} %`);

/**
 * Veränderung als Badge („↗ +12 %“), dahinter leise der Bezug. Mehr ist grün, weniger rot, gleich neutral
 * (wie die Recaps im Quantified-Self-Dashboard). Ohne Vorzeitraum (nichts geschaut oder zu neu) gibt es keinen Vergleich.
 */
export function Delta({ v, tage }: { v: Vergleich; tage: number }) {
  const { t, f } = sprache();
  if (v.vorher <= 0) return <p className={css.delta}>{t.statistik.davorNichts}</p>;
  const d = Math.round(((v.jetzt - v.vorher) / v.vorher) * 100);
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  return (
    <p className={css.delta}>
      <span className={css.badge} data-ton={d > 0 ? "mehr" : d < 0 ? "weniger" : undefined}>
        <Icon aria-hidden />
        {d === 0 ? "±0 %" : `${d > 0 ? "+" : "−"}${f.zahl(Math.abs(d))} %`}
      </span>
      {t.statistik.zuDenTagenDavor(tage)}
    </p>
  );
}

/** „85 Std.“, unter einer Stunde „52 Min.“ */
export const dauerKurz = (s: number) => sprache().t.beliebt.dauer(s);

/** Stunden mit einer Nachkommastelle unter 10, sonst ganz */
export const stundenText = (h: number) => sprache().f.zahl(h, { maximumFractionDigits: h < 10 ? 1 : 0 });

/** Reihe aus Posterkacheln, jede führt zum Titel in Plex. `einheit` macht aus der Zahl den Nebentext, dahinter die geschaute Zeit. */
export function PosterReihe({ titel, einheit }: { titel: PosterTitel[]; einheit: (plays: number) => string }) {
  const { t } = sprache();
  return (
    <div className={css.poster}>
      {titel.map((x) => (
        <a className="pp" key={x.href} href={x.href} target="_blank" rel="noopener" aria-label={t.statistik.posterAnsehen(x.titel, einheit(x.plays), x.sekunden ? dauerKurz(x.sekunden) : null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Poster über den eigenen Bild-Proxy */}
          <img src={x.poster} alt="" width={300} height={450} loading="lazy" decoding="async" />
          <b>{x.titel}</b>
          <small>
            <span className="pp-wert">
              <Play aria-hidden />
              {einheit(x.plays)}
            </span>
            {x.sekunden > 0 && (
              <span className="pp-zweit">
                <Clock aria-hidden />
                {dauerKurz(x.sekunden)}
              </span>
            )}
          </small>
        </a>
      ))}
    </div>
  );
}

/** Eine Zeile je Anteil, die Spur zeigt den Anteil an allen, die größte ist gelb. Geräte bekommen ihre Markenfläche. */
export function Anteile({ zeilen }: { zeilen: Anteil[] }) {
  const { t } = sprache();
  const summe = zeilen.reduce((a, z) => a + z.plays, 0);
  const max = Math.max(...zeilen.map((z) => z.plays));
  return (
    <ul className={css.anteile}>
      {zeilen.map((z) => (
        <li key={z.name} title={t.statistik.wiedergabenTitel(z.plays)}>
          {z.marke && <Plate plate={MARKEN[z.marke].plate} className={css.marke} scale={0.8} />}
          <span className={css.name}>{z.name}</span>
          <span className={css.spur}>
            <i data-top={z.plays === max ? "" : undefined} style={{ width: `${Math.max(2, prozent(z.plays, summe))}%` }} />
          </span>
          <b>{prozentText(z.plays, summe)}</b>
        </li>
      ))}
    </ul>
  );
}

/**
 * Aufteilung in einem Balken. Medienarten (Serien, Filme, Anime) haben feste Farben und ihr Icon (`components/arten.ts`),
 * alles andere: der größte Teil gelb, die anderen in neutralen Stufen. Darunter die Namen.
 */
export function Aufteilung({ zeilen }: { zeilen: Anteil[] }) {
  const { t } = sprache();
  const summe = zeilen.reduce((a, z) => a + z.plays, 0);
  const arten = zeilen.every((z) => z.art);
  return (
    <>
      <div className={css.stapel} role="img" aria-label={zeilen.map((z) => `${z.name} ${prozentText(z.plays, summe).replace("%", t.statistik.prozentLesen)}`).join(", ")}>
        {zeilen.map((z, i) => (
          <i key={z.name} data-stufe={i} style={{ flexGrow: z.plays, background: arten ? ART[z.art!].farbe : undefined }} />
        ))}
      </div>
      <ul className={css.legende}>
        {zeilen.map((z, i) => {
          const a = arten ? ART[z.art!] : null;
          return (
            <li key={z.name}>
              {a ? <a.Icon aria-hidden style={{ color: a.farbe }} /> : <i data-stufe={i} aria-hidden="true" />}
              <span>{z.name}</span>
              <b>{prozentText(z.plays, summe)}</b>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Umschalter als Links: der Zustand steht in der Adresse, die Seite rendert serverseitig neu */
export function Umschalter({ label, optionen }: { label: string; optionen: { href: string; text: string; aktiv: boolean; aus?: boolean }[] }) {
  return (
    <nav className={css.umschalter} aria-label={label}>
      {optionen.map((o) =>
        o.aus ? (
          <span key={o.text} aria-disabled="true">
            {o.text}
          </span>
        ) : (
          <Link key={o.text} href={o.href} replace scroll={false} aria-current={o.aktiv ? "true" : undefined}>
            {o.text}
          </Link>
        ),
      )}
    </nav>
  );
}
