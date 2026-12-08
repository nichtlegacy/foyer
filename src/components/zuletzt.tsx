import { Reihe } from "@/app/sammlungen/reihe";
import s from "@/app/sammlungen/sammlungen.module.css";
import type { NeuReihe } from "@/lib/typen";
import { sprache } from "@/server/sprache";
import { ART } from "./arten";
import css from "./zuletzt.module.css";

/**
 * „Zuletzt hinzugefügt“: je Reihe (eine Bibliothek, oder „Filme“ bzw. „Serien“, siehe `zuletzt.modus`) eine seitlich scrollbare Reihe
 * wie auf /sammlungen (`Reihe`), Kopf mit dem Namen und dem Icon der Medienart. Unter dem Poster Jahr bzw. Staffel und wann.
 */
export function Zuletzt({ reihen }: { reihen: NeuReihe[] }) {
  if (!reihen.length) return null;
  const { t } = sprache();
  const ICON = { movie: "filme", show: "serien" } as const;
  return (
    <section className="sec" id="neu">
      <div className="sec-head">
        <h2>{t.zuletzt.titel}</h2>
      </div>
      {reihen.map((r, i) => {
        const { Icon } = ART[ICON[r.art]];
        return (
          <div className={css.gruppe} key={`${i}:${r.name}`}>
            <div className={css.kopf}>
              <h3>
                <Icon aria-hidden />
                {r.name}
              </h3>
            </div>
            <Reihe label={t.zuletzt.reihe(r.name)}>
              {r.titel.map((x) => (
                <li className={s.karte} key={x.ratingKey}>
                  <a href={x.href} target="_blank" rel="noopener" aria-label={t.zuletzt.oeffnen(x.titel, x.zeile, x.wann)}>
                    <span className={s.poster}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- Poster über den eigenen Bild-Proxy */}
                      <img src={x.poster} alt="" width={300} height={450} loading="lazy" decoding="async" />
                    </span>
                    <b className={s.titel}>{x.titel}</b>
                    <small className={css.zeile}>{x.zeile}</small>
                    <small className={s.anzahl}>{x.wann}</small>
                  </a>
                </li>
              ))}
            </Reihe>
          </div>
        );
      })}
    </section>
  );
}
