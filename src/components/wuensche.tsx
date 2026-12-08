import { Film, Tv } from "lucide-react";
import { Reihe } from "@/app/sammlungen/reihe";
import s from "@/app/sammlungen/sammlungen.module.css";
import type { WunschKarte } from "@/lib/typen";
import { sprache } from "@/server/sprache";
import css from "./wuensche.module.css";

/**
 * „Zuletzt gewünscht“: die neuesten Wünsche aus Seerr als seitlich scrollbare Posterreihe wie auf /sammlungen (`Reihe`),
 * ohne Namen. Mit konfiguriertem Link öffnet ein Klick den Titel in Seerr. Der Stand steht als Punkt unter dem Poster.
 */
export function Wuensche({ liste }: { liste: WunschKarte[] }) {
  if (!liste.length) return null;
  const { t } = sprache();
  const STAND = t.wuensche.stand;
  return (
    <section className="sec" id="wuensche">
      <div className="sec-head">
        <h2>{t.wuensche.titel}</h2>
      </div>
      <Reihe label={t.wuensche.titel}>
        {liste.map((w) => {
          const Icon = w.art === "tv" ? Tv : Film;
          const Karte = w.href ? "a" : "div";
          const link = w.href ? { href: w.href, target: "_blank", rel: "noopener", "aria-label": t.wuensche.oeffnen(`${w.titel}${w.jahr ? ` (${w.jahr})` : ""}`, STAND[w.stand], w.wann) } : {};
          return (
            <li className={s.karte} key={`${w.art}:${w.tmdbId}`}>
              <Karte {...link}>
                <span className={`${s.poster} ${css.poster}`}>
                  <Icon aria-hidden />
                  {w.poster && (
                    // eslint-disable-next-line @next/next/no-img-element -- Poster über den eigenen Proxy (/wunschbild)
                    <img src={w.poster} alt="" width={300} height={450} loading="lazy" decoding="async" />
                  )}
                </span>
                <b className={s.titel}>{w.titel}</b>
                <small className={css.stand} data-stand={w.stand}>
                  {STAND[w.stand]}
                </small>
                <small className={s.anzahl}>{w.wann}</small>
              </Karte>
            </li>
          );
        })}
      </Reihe>
    </section>
  );
}
