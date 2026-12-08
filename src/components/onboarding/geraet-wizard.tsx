"use client";

import { Check, ExternalLink, LifeBuoy } from "lucide-react";
import type { ReactNode } from "react";
import s from "@/app/willkommen/willkommen.module.css";
import { Zoom } from "@/components/bildansicht";
import { Logo } from "@/components/logo";
import { useSprache } from "@/components/sprache-kontext";
import { APPS, type AppInfo } from "@/lib/apps";
import { useTeil } from "./rahmen";
import { Zeichen } from "./zeichen";

/** Ein Schritt einer Anleitung, aus der MDX-Datei gelöst (src/components/onboarding/anleitung.tsx). */
export interface SchrittTeil {
  id: string;
  titel: string;
  wichtig: boolean;
  text: ReactNode[];
  bilder: ReactNode[];
  quer: boolean;
}

function Symbol({ app }: { app: AppInfo }) {
  const y = app.symbol;
  return "src" in y ? (
    // eslint-disable-next-line @next/next/no-img-element -- statisches Bild aus public/
    <img className={s.appSymbol} src={y.src} alt="" width={72} height={72} />
  ) : (
    <span className={`plate ${s.appSymbol}`} style={{ background: y.bg }}>
      <Logo id={y.brand} h={34} color={y.color} />
    </span>
  );
}

/** Die App zur Anleitung: Symbol, Name, Links in die Stores (oder wo man sie auf dem Gerät findet). */
function AppKarte({ app, slug }: { app: AppInfo; slug: string }) {
  const { t } = useSprache();
  const je = t.apps.je[slug];
  return (
    <section className={s.app} aria-label={t.apps.app(app.name)}>
      <div className={s.appKopf}>
        <Symbol app={app} />
        <div>
          <h3>{app.name}</h3>
          <p>{je?.wo ? t.apps.aufDemGeraet(je.wo) : t.apps.von(app.von)}</p>
        </div>
      </div>
      {app.stores.length > 0 && (
        <div className={s.stores}>
          {app.stores.map((st, k) => (
            <a key={st.href} className={`btn ${k === 0 ? "primary" : "soft"}`} href={st.href} target="_blank" rel="noopener">
              {st.name ?? t.apps.stores[st.schluessel!]}
              <ExternalLink aria-hidden />
            </a>
          ))}
        </div>
      )}
      {app.bilder && (
        <div className={s.appBilder}>
          {app.bilder.map((b, k) => (
            <figure key={b.src} className="shot land">
              <Zoom src={b.src} alt={je?.bilder?.[k]?.alt ?? ""} />
              <figcaption>{t.apps.bildVon(je?.bilder?.[k]?.quelle ?? "")}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * Eine Anleitung in einer Ansicht: links Gerät und Schrittliste (am Handy eine Leiste), rechts der aktuelle Schritt.
 * Der Schritt liegt in der Hülle (`useTeil`), Weiter und Zurück im Fuß wie auch die Liste ändern ihn, ohne dass die Seite lädt.
 */
/** `geraet`: Titel und Kurzsatz des Geräts in der Sprache der Instanz (kommen vom Server, der Browser hat die Inhalte nicht) */
export function GeraetWizard({ slug, geraet: g, schritte }: { slug: string; geraet: { titel: string; kurz: string }; schritte: SchrittTeil[] }) {
  const { i, setze } = useTeil();
  const { t } = useSprache();
  const app = APPS[slug];
  const n = schritte.length;
  const akt = schritte[Math.min(Math.max(i, 1), n) - 1];

  return (
    <div className={s.wiz}>
      <aside className={s.seite}>
        <header className={s.gkopf}>
          <Zeichen slug={slug} />
          <div>
            <h1>{g.titel}</h1>
            <p>{g.kurz}</p>
          </div>
        </header>

        <nav aria-label={t.onboarding.anleitung.schritte}>
          <ol className={s.schritte}>
            {schritte.map((st, j) => (
              <li key={st.id}>
                <button type="button" className={s.eintrag} aria-current={j + 1 === i ? "step" : undefined} data-fertig={j + 1 < i || undefined} onClick={() => setze(j + 1)}>
                  <span className={s.nr}>{j + 1 < i ? <Check aria-hidden /> : j + 1}</span>
                  {st.titel}
                </button>
              </li>
            ))}
          </ol>
          <div className={s.segmente}>
            {schritte.map((st, j) => (
              <button key={st.id} type="button" aria-label={t.onboarding.anleitung.schritt(j + 1, st.titel)} aria-current={j + 1 === i ? "step" : undefined} data-fertig={j + 1 <= i || undefined} onClick={() => setze(j + 1)} />
            ))}
          </div>
        </nav>
      </aside>

      <article className={s.panel} key={akt.id}>
        <p className={s.zaehler}>{t.onboarding.anleitung.zaehler(i, n)}</p>
        <h2 data-fokus>{akt.titel}</h2>
        {app && app.schritt === akt.id && <AppKarte app={app} slug={slug} />}
        <div className={`${s.pinhalt}${akt.bilder.length && !akt.quer ? ` ${s.mitBild}` : ""}`}>
          <div className={s.text}>{akt.text}</div>
          {akt.bilder.length > 0 && <div className={s.medien}>{akt.bilder}</div>}
        </div>
        <p className={s.hilfe}>
          <LifeBuoy aria-hidden />
          <span>
            {t.onboarding.anleitung.hilfe.vor}
            <a href="/hilfe" target="_blank" rel="noopener">
              {t.onboarding.anleitung.hilfe.link}
            </a>
            {t.onboarding.anleitung.hilfe.nach}
          </span>
        </p>
      </article>
    </div>
  );
}
