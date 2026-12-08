import Link from "next/link";
import { Suspense } from "react";
import s from "@/app/willkommen/willkommen.module.css";
import { ICON, iconArt } from "@/components/bibliotheken-karte";
import type { BibliothekInfo } from "@/lib/bibliotheken";
import type { Sammlung } from "@/lib/typen";
import { sichtbare } from "@/server/bibliotheken";
import * as daten from "@/server/daten";
import type { Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import css from "./bibliotheken.module.css";

const POSTER = 4;
/** So viele Bibliotheken stellt das Onboarding vor */
const VORGESTELLT = 6;

function Kachel({ b, liste, zielErste }: { b: BibliothekInfo; liste?: Sammlung[]; zielErste: boolean }) {
  const { t, f } = sprache();
  const Icon = ICON[iconArt(b)];
  const poster = liste?.slice(0, POSTER) ?? [];
  return (
    <li className={css.kachel}>
      <Link href={zielErste ? "/sammlungen" : `/sammlungen?bereich=${b.id}`} target="_blank" rel="noopener" className={css.ganz} aria-label={t.onboarding.sammlungen.ansehen(b.name)}>
        <div className={css.poster} aria-hidden="true">
          {poster.length ? (
            poster.map((c) => (
              // eslint-disable-next-line @next/next/no-img-element -- Poster kommt über den eigenen Bild-Proxy
              <img key={c.ratingKey} src={c.poster} alt="" width={300} height={450} loading="lazy" decoding="async" />
            ))
          ) : (
            <span className={css.leer}>
              <Icon />
            </span>
          )}
        </div>
        <div className={css.info}>
          <h3>{b.name}</h3>
          {liste && (
            <span className={css.zahl}>
              <b>{f.zahl(liste.length)}</b> {t.onboarding.sammlungen.sammlung(liste.length)}
            </span>
          )}
          {b.kurz && <p>{b.kurz}</p>}
        </div>
      </Link>
    </li>
  );
}

/** Die Film- und Serienbibliotheken der Person mit den Postern ihrer ersten Sammlungen; ohne Sammlungen entfällt die Kachel */
async function Kacheln({ session }: { session: Session }) {
  const { t } = sprache();
  const bibs = (await sichtbare(session)).filter((b) => b.typ !== "artist");
  const je = await Promise.all(bibs.map(async (b) => ({ b, q: await daten.sammlungen(session, b.id) })));
  const mit = je.filter((x) => !x.q.data || x.q.data.length > 0);
  const da = mit.slice(0, VORGESTELLT);
  return (
    <>
      <ul className={css.raster}>
        {da.map(({ b, q }) => (
          <Kachel key={b.id} b={b} liste={q.data} zielErste={b.id === bibs[0].id} />
        ))}
      </ul>
      {mit.length > da.length && <p className={s.klein}>{t.onboarding.sammlungen.weitere}</p>}
    </>
  );
}

/** Platzhalter mit gleicher Höhe wie die Kacheln */
function Skelett() {
  return (
    <ul className={css.raster} aria-busy="true" aria-label={sprache().t.onboarding.sammlungen.laedt}>
      {Array.from({ length: VORGESTELLT }, (_, id) => (
        <li className={css.kachel} key={id}>
          <div className={css.poster}>
            {Array.from({ length: POSTER }, (_, i) => (
              <span key={i} className="sk" style={{ aspectRatio: "2 / 3", borderRadius: 8 }} />
            ))}
          </div>
          <div className={css.info}>
            <span className="sk" style={{ width: "55%", height: 20 }} />
            <span className="sk" style={{ width: "85%", height: 16, marginTop: 6, gridColumn: "1 / -1" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Onboarding „Sammlungen“: dass es sie gibt, wo man sie in Plex findet (Reiter „Sammlungen“ in der Bibliothek) und im Guide,
 * mit den Bibliotheken der Person als Kacheln (höchstens sechs). Nur Bibliotheken der Person, mit Inhaltsfilter (daten.sammlungen).
 */
export function Sammlungen({ session }: { session: Session }) {
  const st = sprache().t.onboarding.sammlungen;
  return (
    <>
      <h1 className={s.h1} data-fokus>
        {st.h1}
      </h1>
      <p className={s.lead}>
        {st.lead.vor}
        <span className="ui">{st.lead.ui}</span>
        {st.lead.nach}
      </p>
      <Suspense fallback={<Skelett />}>
        <Kacheln session={session} />
      </Suspense>
    </>
  );
}
