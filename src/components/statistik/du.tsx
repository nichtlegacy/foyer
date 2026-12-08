import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { DuStatistik } from "@/lib/typen";
import { dauerText } from "@/server/format";
import { Heatmap } from "./heatmap";
import { MARKEN } from "@/lib/marken";
import { sprache } from "@/server/sprache";
import { Plate } from "../plate";
import { Anteile, Aufteilung, Delta, PosterReihe, stundenText } from "./teile";
import { Verlauf } from "./verlauf";
import css from "./statistik.module.css";

/** Ab diesem Anteil umgewandelter Wiedergaben weisen wir auf die Hilfe hin */
export const UMGEWANDELT_HINWEIS = 0.2;

/**
 * Statistik „Du“ (eigene Sitzung) oder „Server“ (alle, anonym): Überblick, wann, was und wie geschaut wird, dazu zwei Momente.
 * Beim Server statt „Meiste Folgen“ die Spitze gleichzeitiger Streams; die Texte sprechen dann nicht von „du“.
 */
export function Du({ s, server = false }: { s: DuStatistik; server?: boolean }) {
  const { t, f } = sprache();
  const n = f.zahl;
  const tagText = (iso: string) => f.datum(`${iso}T12:00:00Z`, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const zeitText = (sek: number) => f.datum(sek * 1000, { weekday: "long", day: "numeric", month: "long", hour: "numeric" });
  const leer = s.plays.jetzt === 0;
  const q = s.qualitaet;
  const qGesamt = q.original + q.umgewandelt;
  const original = qGesamt ? Math.round((q.original / qGesamt) * 100) : 0;
  return (
    <>
      <div className="card">
        <div className={css.zahlen}>
          <div>
            <h3>{t.statistik.geschaut}</h3>
            <div className="fig">
              <b>{stundenText(s.stunden.jetzt)}</b>
              <span>{t.statistik.std}</span>
            </div>
            <Delta v={s.stunden} tage={s.tage} />
          </div>
          <div>
            <h3>{t.statistik.wiedergaben}</h3>
            <div className="fig">
              <b>{n(s.plays.jetzt)}</b>
            </div>
            <Delta v={s.plays} tage={s.tage} />
          </div>
        </div>
        {leer ? <p className={css.leer}>{server ? t.statistik.nichtsGeschautServer(s.tage) : t.statistik.nichtsGeschautDu(s.tage)}</p> : <Verlauf punkte={s.verlauf} monate={s.tage > 31} />}
      </div>

      {!leer && (
        <>
          <section className="sec">
            <div className="sec-head">
              <h2>{server ? t.statistik.wannServer : t.statistik.wannDu}</h2>
            </div>
            <div className={css.zweiDrittel}>
              <div className="card">
                {s.heatmapSatz && <p className={css.satz}>{s.heatmapSatz}</p>}
                <Heatmap werte={s.heatmap} />
              </div>
              <div className={css.momente}>
                {s.marathon && (
                  <div className="card">
                    <h3>{server ? t.statistik.laengsterTagServer : t.statistik.laengsterTagDu}</h3>
                    <div className="fig">
                      <b>{dauerText(s.marathon.sekunden * 1000, t)}</b>
                    </div>
                    <p className={`${css.moment} ${css.einzeilig}`}>
                      {t.statistik.tagTitel(tagText(s.marathon.datum), s.marathon.titel)}
                    </p>
                  </div>
                )}
                {s.spitze && (
                  <div className="card">
                    <h3>{t.statistik.meisteStreams}</h3>
                    <div className="fig">
                      <b>{n(s.spitze.anzahl)}</b>
                    </div>
                    <p className={`${css.moment} ${css.einzeilig}`}>{zeitText(s.spitze.start)}</p>
                  </div>
                )}
                {s.meisteFolgen && (
                  <div className={`card ${css.mitPoster}`}>
                    <div>
                      <h3>{t.statistik.meisteFolgen}</h3>
                      <div className="fig">
                        <b className={css.titelZahl}>{s.meisteFolgen.serie}</b>
                      </div>
                      <p className={css.moment}>{t.statistik.verschiedeneFolgen(s.meisteFolgen.folgen)}</p>
                    </div>
                    {s.meisteFolgen.poster && (
                      <a className={css.serienPoster} href={s.meisteFolgen.href ?? undefined} target="_blank" rel="noopener" aria-label={t.statistik.posterTitel(s.meisteFolgen.serie)}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- Poster über den eigenen Bild-Proxy */}
                        <img src={s.meisteFolgen.poster} alt="" width={300} height={450} loading="lazy" decoding="async" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="sec">
            <div className="sec-head">
              <h2>{server ? t.statistik.wasServer : t.statistik.wasDu}</h2>
            </div>
            <div className={css.stapelKarten}>
              {(s.arten.length > 0 || s.aufloesung.length > 0) && (
                <div className={css.zwei}>
                  {s.arten.length > 0 && (
                    <div className="card">
                      <h3>{t.statistik.aufteilung}</h3>
                      <Aufteilung zeilen={s.arten} />
                    </div>
                  )}
                  {s.aufloesung.length > 0 && (
                    <div className="card">
                      <h3>{t.statistik.aufloesung}</h3>
                      <Aufteilung zeilen={s.aufloesung} />
                    </div>
                  )}
                </div>
              )}
              {s.serien.length > 0 && (
                <div className="card">
                  <h3>{t.statistik.meistSerien}</h3>
                  <PosterReihe titel={s.serien} einheit={t.statistik.folgen} />
                </div>
              )}
              {s.filme.length > 0 && (
                <div className="card">
                  <h3>{t.statistik.meistFilme}</h3>
                  <PosterReihe titel={s.filme} einheit={t.statistik.mal} />
                </div>
              )}
            </div>
          </section>

          <section className="sec">
            <div className="sec-head">
              <h2>{server ? t.statistik.wieServer : t.statistik.wieDu}</h2>
            </div>
            <div className={css.zwei}>
              {s.geraete.length > 0 && (
                <div className="card">
                  <h3>{t.statistik.geraete}</h3>
                  <Anteile zeilen={s.geraete} />
                </div>
              )}
              {qGesamt > 0 && (
                <div className="card">
                  <h3>{t.statistik.originalqualitaet}</h3>
                  <div className="fig">
                    <b>{original} %</b>
                    <span>{t.statistik.unveraendertAbgespielt}</span>
                  </div>
                  <Aufteilung
                    zeilen={[
                      { name: t.statistik.direkt, plays: q.direkt },
                      { name: t.statistik.directStream, plays: q.kopie },
                      { name: t.statistik.umgewandelt, plays: q.umgewandelt },
                    ].filter((z) => z.plays > 0)}
                  />
                  {s.umgewandeltAuf.length > 0 && (
                    <>
                      <h4 className={css.unterkopf}>{t.statistik.umgewandeltAuf}</h4>
                      <ul className={`${css.anteile} ${css.umw}`}>
                        {s.umgewandeltAuf.map((g) => (
                          <li key={g.marke} title={t.statistik.umgewandeltTitel(g.umgewandelt, g.plays)}>
                            <Plate plate={MARKEN[g.marke].plate} className={css.marke} scale={0.8} />
                            <span className={css.name}>{g.name}</span>
                            <span className={css.spur}>
                              <i style={{ width: `${Math.max(2, Math.round((g.umgewandelt / g.plays) * 100))}%` }} />
                            </span>
                            <b>
                              {t.statistik.umgewandeltVon(g.umgewandelt, g.plays)}
                            </b>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {q.umgewandelt / qGesamt >= UMGEWANDELT_HINWEIS && (
                    <Link className={css.mehr} href="/hilfe/direct-play">
                      {t.statistik.warumUmwandelt}
                      <ChevronRight aria-hidden />
                    </Link>
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
