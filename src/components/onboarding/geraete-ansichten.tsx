import { ExternalLink, Info } from "lucide-react";
import Link from "next/link";
import s from "@/app/willkommen/willkommen.module.css";
import { geraet, kacheln } from "@/content/geraete";
import { sprache } from "@/server/sprache";
import { GeraeteWahl } from "./geraete-wahl";
import { Zeichen } from "./zeichen";

/** Schritt „Deine Geräte“: Auswahlkarten nach Art des Geräts. */
export function GeraeteAuswahl({ vorgewaehlt }: { vorgewaehlt: string[] }) {
  const { t, locale } = sprache();
  return (
    <>
      <h1 className={s.h1} data-fokus>
        {t.onboarding.auswahl.h1}
      </h1>
      <p className={s.lead}>{t.onboarding.auswahl.lead}</p>
      <GeraeteWahl vorgewaehlt={vorgewaehlt} texte={kacheln(locale).map(({ slug, titel, kurz }) => ({ slug, titel, kurz }))} />
    </>
  );
}

/** Fehlt die MDX-Datei, gibt es nur diesen Hinweis. */
export function AnleitungFehlt({ slug }: { slug: string }) {
  const { t, locale } = sprache();
  const g = geraet(slug, locale)!;
  return (
    <>
      <header className={s.gkopf}>
        <Zeichen slug={slug} />
        <div>
          <h1 data-fokus>{g.titel}</h1>
          <p>{g.kurz}</p>
        </div>
      </header>
      <div className={`note ${s.hinweis}`}>
        <Info aria-hidden />
        <div>
          <p>
            <b>{t.onboarding.anleitung.entstehtGerade(g.titel)}</b>{t.onboarding.anleitung.entstehtRest}
          </p>
          <p>
            <Link href={`/geraete/${slug}`} target="_blank" rel="noopener">
              {t.onboarding.anleitung.geraeteseiteOeffnen}
              <ExternalLink aria-hidden />
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
