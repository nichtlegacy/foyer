import Link from "next/link";
import { Suspense } from "react";
import s from "@/app/willkommen/willkommen.module.css";
import { ICON, iconArt } from "@/components/bibliotheken-karte";
import type { BibliothekInfo } from "@/lib/bibliotheken";
import type { Regal } from "@/lib/typen";
import { sichtbare } from "@/server/bibliotheken";
import * as daten from "@/server/daten";
import type { Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import css from "./bibliotheken.module.css";

const POSTER = 4;

function Kachel({ b, z }: { b: BibliothekInfo; z?: Regal }) {
  const { t, f } = sprache();
  const Icon = ICON[iconArt(b)];
  const typ = z?.typ ?? b.typ;
  const bt = t.onboarding.bibliotheken;
  const einheit = typ === "movie" ? bt.film(z?.anzahl) : typ === "show" ? bt.serie(z?.anzahl) : bt.kuenstler;
  const titel = z?.titel.slice(0, POSTER) ?? [];
  return (
    <li className={css.kachel}>
      <div className={css.poster} data-quadrat={typ === "artist" ? "" : undefined} aria-hidden="true">
        {titel.length ? (
          titel.map((t) => (
            // eslint-disable-next-line @next/next/no-img-element -- Poster kommt über den eigenen Bild-Proxy
            <img key={t.ratingKey} src={t.poster} alt="" width={300} height={typ === "artist" ? 300 : 450} loading="lazy" decoding="async" />
          ))
        ) : (
          <span className={css.leer}>
            <Icon />
          </span>
        )}
      </div>
      <div className={css.info}>
        <h3>{b.name}</h3>
        {z && z.anzahl > 0 && (
          <span className={css.zahl}>
            <b>{f.zahl(z.anzahl)}</b> {einheit}
          </span>
        )}
        {b.kurz && <p>{b.kurz}</p>}
      </div>
    </li>
  );
}

/** Die Bibliotheken der Person (nie die ausgeblendeten) mit ihren frischesten Postern. Ohne Daten bleibt je Kachel das Zeichen. */
async function Kacheln({ session }: { session: Session }) {
  const [q, sichtbar] = await Promise.all([daten.regale(session), sichtbare(session)]);
  const nachId = new Map((q.data ?? []).map((r) => [r.id, r]));
  return (
    <ul className={css.raster}>
      {sichtbar.map((b) => (
        <Kachel key={b.id} b={b} z={nachId.get(b.id)} />
      ))}
    </ul>
  );
}

/** Platzhalter: die Bibliotheken der Person stehen vorab fest, Name und Kurztext sind fest (gleiche Höhe wie `Kachel`), nur Poster und Anzahl kommen nach */
function Skelett({ sichtbar }: { sichtbar: BibliothekInfo[] }) {
  return (
    <ul className={css.raster} aria-busy="true" aria-label={sprache().t.onboarding.bibliotheken.laedt}>
      {sichtbar.map((b) => (
        <li className={css.kachel} key={b.id}>
          <div className={css.poster}>
            <span className={`sk ${css.leer}`} style={{ borderRadius: 8 }} />
          </div>
          <div className={css.info}>
            <h3>{b.name}</h3>
            <span className={css.zahl}>
              <span className="sk" style={{ display: "inline-block", width: 64, height: 14, verticalAlign: "middle" }} />
            </span>
            {b.kurz && <p>{b.kurz}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export async function Bibliotheken({ session }: { session: Session }) {
  const sichtbar = await sichtbare(session);
  const bt = sprache().t.onboarding.bibliotheken;
  return (
    <>
      <h1 className={s.h1} data-fokus>
        {bt.h1}
      </h1>
      <p className={s.lead}>{bt.lead}</p>
      <Suspense fallback={<Skelett sichtbar={sichtbar} />}>
        <Kacheln session={session} />
      </Suspense>
      <p className={s.klein}>
        {bt.mehr.vor}
        <Link href="/bibliothek" target="_blank" rel="noopener" className={css.link}>
          {bt.mehr.link}
        </Link>
        {bt.mehr.nach}
      </p>
    </>
  );
}
