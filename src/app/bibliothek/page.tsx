import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { BetreiberHinweis } from "@/components/betreiber-hinweis";
import { seite } from "@/lib/seo";
import { sichtbare } from "@/server/bibliotheken";
import { dienste } from "@/server/dienste";
import { instanz } from "@/server/instanz";
import * as daten from "@/server/daten";
import { getSession, type Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import css from "./bibliothek.module.css";
import { Anmelden, Karte, RegaleSkelett, Wand, WandSkelett, Wunsch, Zahlen, ZahlenSkelett } from "./teile";

export const generateMetadata = (): Metadata => seite(sprache().t.bibliothek.titel, sprache().t.bibliothek.beschreibung(instanz().name));

/** Je Anfrage einmal: Kopf, Wand und Regale teilen sich die Abfrage */
const regale = cache((s: Session) => daten.regale(s));

async function KopfWand({ s }: { s: Session }) {
  const q = await regale(s);
  return q.data ? <Wand regale={q.data} /> : null;
}

async function KopfZahlen({ s }: { s: Session }) {
  const [q, b] = await Promise.all([regale(s), daten.bestand(s)]);
  return q.data?.length ? <Zahlen regale={q.data} ohneDoppelte={b.data} /> : null;
}

/** Angemeldet: die eigenen Bibliotheken mit Zahlen und Postern. Ist Plex nicht erreichbar, bleibt der Text ohne beides. */
async function Meine({ s }: { s: Session }) {
  const [q, sicht] = await Promise.all([regale(s), sichtbare(s)]);
  const nachId = new Map((q.data ?? []).map((r) => [r.id, r]));
  return (
    <>
      {!q.data && <p className="lead">{sprache().t.bibliothek.nichtAbrufbar}</p>}
      <div className={css.liste}>
        {sicht.map((b) => (
          <Karte key={b.id} b={b} z={nachId.get(b.id)} titel={nachId.get(b.id)?.titel} />
        ))}
      </div>
    </>
  );
}

/** Bibliothek: nur angemeldet, die eigenen Bibliotheken mit Postern und Anzahlen. Ausgeloggt nur der Hinweis zum Anmelden (privat). */
export default async function BibliothekSeite() {
  const { name } = instanz();
  const { t } = sprache();
  const s = await getSession();
  const sicht = s ? await sichtbare(s) : [];
  if (!s)
    return (
      <div className={`wrap ${css.seite}`}>
        <header className={css.hero}>
          <div className={css.herotext}>
            <h1>{t.bibliothek.titel}</h1>
            <p>{t.bibliothek.lead(name)}</p>
            <Anmelden />
          </div>
        </header>
      </div>
    );
  return (
    <div className={`wrap ${css.seite}`}>
      <header className={css.hero}>
        <div className={css.herotext}>
          <h1>{t.bibliothek.titel}</h1>
          <p>{t.bibliothek.lead(name)}</p>
          <Suspense fallback={<ZahlenSkelett anime={sicht.some((b) => b.merkmale.includes("anime"))} />}>
            <KopfZahlen s={s} />
          </Suspense>
        </div>
        <Suspense fallback={<WandSkelett />}>
          <KopfWand s={s} />
        </Suspense>
      </header>

      <BetreiberHinweis ort="bibliothek" />

      {/* Der Weg eines Wunsches führt über Seerr: ohne Seerr gibt es den Abschnitt nicht */}
      {dienste().seerr && (
        <section className="sec" id="wunsch">
          <div className="sec-head">
            <h2>{t.bibliothek.wieNeues}</h2>
          </div>
          <Wunsch />
        </section>
      )}

      <section className="sec">
        <div className="sec-head">
          <h2>{t.bibliothek.deine}</h2>
        </div>
        <Suspense fallback={<RegaleSkelett infos={sicht} />}>
          <Meine s={s} />
        </Suspense>
      </section>
    </div>
  );
}
