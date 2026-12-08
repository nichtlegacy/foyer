import { ArrowUpRight, Check } from "lucide-react";
import Link from "next/link";
import s from "@/app/willkommen/willkommen.module.css";
import { Plate } from "@/components/plate";
import { geraet } from "@/content/geraete";
import { MARKEN } from "@/lib/marken";
import { plexWeb } from "@/lib/plex-links";
import type { GeraetNutzung } from "@/lib/typen";
import { wahlTitel } from "./zeichen";
import { Markenzeichen } from "@/components/markenzeichen";
import { Wortmarke } from "@/components/wortmarke";
import { instanz } from "@/server/instanz";
import { seerrLink } from "@/server/links";
import { sprache } from "@/server/sprache";

/** Geräte, die Tautulli für die Person kennt, als Slugs der Anleitungen. */
export function vorschlag(nutzung: GeraetNutzung[] | undefined): string[] {
  return [...new Set((nutzung ?? []).map((g) => MARKEN[g.marke].anleitung).filter((a): a is string => !!a && a !== "privatsphaere"))];
}

/** Was jetzt kommt; der Punkt „Wünsche“ nur mit Seerr */
export function Willkommen({ name, seerr }: { name: string; seerr: boolean }) {
  const w = sprache().t.onboarding.willkommen;
  return (
    <>
      <h1 className={s.h1} data-fokus>
        {w.h1(name)}
      </h1>
      <p className={s.lead}>{w.lead}</p>
      <h2 className={s.h2}>{w.wasJetztKommt}</h2>
      <ol className={s.plan}>
        {w.plan.filter((p) => seerr || p.id !== "wuensche").map((p) => (
          <li key={p.id}>
            <b>{p.titel}</b>
            <small>{p.text}</small>
          </li>
        ))}
      </ol>
      <p className={s.klein}>{w.klein}</p>
    </>
  );
}

/** Wohin die Einträge der Tour führen (Texte: Wörterbuch onboarding.tour.eintraege, gleiche Ids) */
const GUIDE_ZIEL: Record<string, string> = { anleitungen: "/geraete", sammlungen: "/sammlungen", suche: "/", hilfe: "/hilfe", status: "/#status", geraete: "/#geraete" };

/** Die Tour; „Status“ nur mit Kuma */
export function GuideTour({ status }: { status: boolean }) {
  const tour = sprache().t.onboarding.tour;
  return (
    <>
      <h1 className={s.h1} data-fokus>
        {tour.h1}
      </h1>
      <p className={s.lead}>{tour.lead}</p>
      <ul className={s.tour}>
        {tour.eintraege.filter((e) => status || e.id !== "status").map(({ id, titel, kurz }) => (
          <li key={id}>
            <Link href={GUIDE_ZIEL[id]} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element -- feste Bildschirmfotos aus public/onboarding, ohne Namen, Gerätenamen und Sonderbibliotheken */}
              <img className={s.vorschau} src={`/onboarding/guide-${id}.webp`} alt="" width={640} height={400} loading="lazy" decoding="async" />
              <span className={s.tt}>
                <b>
                  {titel}
                  <ArrowUpRight aria-hidden />
                </b>
                <small>{kurz}</small>
                <span className={s.nur}>{tour.neuerTab}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

const dienste = () => {
  const seerr = seerrLink();
  const { fertig } = sprache().t.onboarding;
  return [
    { name: "Plex", kurz: fertig.plexKurz, href: plexWeb(), logo: "/marken/plex.svg" },
    ...(seerr ? [{ name: "Seerr", kurz: fertig.seerrKurz, href: seerr, logo: "/marken/seerr.svg" }] : []),
  ];
};

export function Fertig({ name, thumb, geraete }: { name: string; thumb?: string; geraete: { slug: string; anleitung: boolean }[] }) {
  const { t, locale } = sprache();
  const f = t.onboarding.fertig;
  return (
    <>
      <div className={s.mitte}>
        <span className={s.ich}>
          <span className={s.ichBild}>
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element -- Avatar kommt über den eigenen Bild-Proxy
              <img src={thumb} alt="" width={72} height={72} />
            ) : (
              name.slice(0, 1).toUpperCase()
            )}
          </span>
          <span className={s.ichHaken}>
            <Check aria-hidden />
          </span>
        </span>
        <h1 className={s.h1} data-fokus>
          {f.h1(name)}
        </h1>
        <p className={s.lead}>{f.lead}</p>
      </div>
      <section className={s.abschnitt}>
        <h2 className={s.h2}>{f.losGehtEs}</h2>
        <ul className={s.los}>
          {dienste().map((d) => (
            <li key={d.name}>
              <a href={d.href} target="_blank" rel="noopener">
                <span className={s.losLogo}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- lokales SVG-Logo */}
                  <img src={d.logo} alt="" width={28} height={28} />
                </span>
                <b>{d.name}</b>
                <small>{d.kurz}</small>
                <ArrowUpRight aria-hidden />
                <span className={s.nur}>{t.onboarding.tour.neuerTab}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      {geraete.length > 0 && (
        <section className={s.abschnitt}>
          <h2 className={s.h2}>{f.deineGeraete}</h2>
          <ul className={s.gitter}>
            {geraete.map(({ slug, anleitung }) => {
              const g = geraet(slug, locale)!;
              return (
              <li key={slug} className={s.karte}>
                <Plate className={s.kPlate} plate={g.plate!} scale={g.plate!.logos.length > 1 ? 0.7 : 0.8} />
                <span className={s.ktext}>
                  <b>{wahlTitel(slug, g.titel, t)}</b>
                  <small>{anleitung ? f.eingerichtet : f.anleitungFolgt}</small>
                </span>
              </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className={s.klein}>{f.klein}</p>
    </>
  );
}

/** Ohne Sitzung: kurze Begrüßung und Login, in derselben ruhigen Hülle. */
export function Begruessung() {
  const { name } = instanz();
  const { t } = sprache();
  return (
    <div className={s.huelle}>
      <header className={s.kopf}>
        <div className={s.kopfIn}>
          <Link className="brand" href="/">
            <span className="mark">
              <Markenzeichen />
            </span>
            <Wortmarke name={name} />
          </Link>
        </div>
      </header>
      <div className={s.buehne}>
        <div className={`${s.mitte} ${s.wechsel}`}>
          <h1 className={s.h1}>{t.onboarding.begruessung.h1(name)}</h1>
          <p className={s.lead}>{t.onboarding.begruessung.lead}</p>
          <p>
            <Link className="btn primary" href="/login?next=/willkommen">
              {t.konto.anmeldenLang}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
