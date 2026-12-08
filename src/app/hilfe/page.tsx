import { ChevronRight, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { icon } from "@/lib/icons";
import { BetreiberHinweis } from "@/components/betreiber-hinweis";
import { WasIstLos } from "@/components/was-ist-los";
import { BEREICHE, hilfeSeiten, type HilfeBereich } from "@/content/hilfe";
import { sprache } from "@/server/sprache";
import * as daten from "@/server/daten";
import { dienste } from "@/server/dienste";
import { seite } from "@/lib/seo";
import { gesamtLage } from "@/lib/status";

export const generateMetadata = (): Metadata => seite(sprache().t.hilfe.titel, sprache().t.hilfe.beschreibung(!!dienste().seerr));

export default async function Hilfe() {
  const verfuegbar = dienste();
  const { t, locale } = sprache();
  const hilfe = hilfeSeiten(locale, verfuegbar);
  // Ohne Kuma gibt es keinen Status und keinen Hinweis darauf
  const st = verfuegbar.kuma ? await daten.status() : null;
  const lage = st?.data ? gesamtLage(st.data.dienste, t) : null;
  return (
    <div className="wrap">
      <header className="phead">
        <h1>{t.hilfe.titel}</h1>
        <p className="lead">{t.hilfe.lead}</p>
        <div className="phead-acts">
          <button className="btn soft" data-search>
            <Search aria-hidden />
            {t.hilfe.durchsuchen}
          </button>
          {st?.data && (
            <Link className="stpill" href="/#status">
              <span className={`dot${lage?.art === "down" ? " bad" : lage?.art === "unklar" ? " unklar" : ""}`} />
              {lage?.satz}
            </Link>
          )}
        </div>
      </header>

      <BetreiberHinweis ort="hilfe" />

      {/* Nur diese Felder an die Client-Komponente: alles Übergebene steht im HTML (Bibliotheks-Suchwörter `extra` gehören nicht dazu) */}
      <WasIstLos seiten={hilfe.filter((h) => h.symptom).map(({ slug, titel, symptom }) => ({ slug, titel, symptom }))} />

      <section className="sec">
        <div className="sec-head">
          <h2>{t.hilfe.alleThemen}</h2>
        </div>
        <div className="help">
          {(Object.entries(BEREICHE) as [HilfeBereich, (typeof BEREICHE)[HilfeBereich]][]).map(([b, info]) => {
            const list = hilfe.filter((h) => h.bereich === b);
            if (!list.length) return null;
            const I = icon(info.icon);
            return (
              <div className="hcol" key={b}>
                <h3>
                  <I aria-hidden />
                  {t.hilfe.bereiche[b]}
                </h3>
                {list.map((h) => (
                  <Link key={h.slug} href={`/hilfe/${h.slug}`}>
                    {h.titel}
                    <ChevronRight aria-hidden />
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </section>

    </div>
  );
}
