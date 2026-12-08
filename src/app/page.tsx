import { ChevronRight, CirclePlay, HandHeart, LogIn, MonitorSmartphone, UserRound } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { BetreiberHinweis } from "@/components/betreiber-hinweis";
import { BeliebtKarte } from "@/components/beliebt";
import { BibliothekenKarte } from "@/components/bibliotheken-karte";
import { DeineGeraete } from "@/components/deine-geraete";
import { Wuensche } from "@/components/wuensche";
import { Zuletzt } from "@/components/zuletzt";
import { GeraeteKacheln } from "@/components/geraete-kacheln";
import { Karussell } from "@/components/karussell";
import { QuelleFehlt } from "@/components/quelle-fehlt";
import { KennzahlenLeiste } from "@/components/kennzahlen";
import { Live } from "@/components/live";
import { GeraeteSkelett, KarussellSkelett, KennzahlenSkelett, LiveSkelett, StatusSkelett, WunschSkelett, ZahlenSkelett, ZuletztSkelett } from "@/components/skelette";
import { StatusKarte } from "@/components/status";
import { WiedergabenKarte } from "@/components/wiedergaben";
import { hilfeSeiten, type HilfeBereich } from "@/content/hilfe";
import type { Dienste } from "@/lib/dienste";
import { MARKEN } from "@/lib/marken";
import { gesehenAus, reihenfolge } from "@/lib/karussell";
import { minutenSeit } from "@/lib/zeit";
import { reihenplan } from "@/lib/zuletzt";
import { sichtbare } from "@/server/bibliotheken";
import * as daten from "@/server/daten";
import { instanz } from "@/server/instanz";
import { kumaDienste } from "@/server/kuma";
import { live } from "@/server/live";
import { dienste } from "@/server/dienste";
import { getSession, type Session } from "@/server/session";
import { sprache } from "@/server/sprache";

async function Neu({ s }: { s: Session }) {
  const q = await daten.neuHinzugefuegt(s);
  if (!q.data?.length) return null;
  return <Karussell slides={reihenfolge(q.data, gesehenAus((await cookies()).get("foyer-gesehen")?.value))} />;
}

async function Laeuft({ s }: { s: Session }) {
  // Auch ohne Stand (Quelle nicht auswertbar) eingebunden: die Karte fehlt dann, lädt aber weiter nach und erscheint, sobald wieder etwas läuft
  return <Live start={(await live(s)) ?? { streams: [], stand: 0 }} />;
}

async function ZuletztNeu({ s }: { s: Session }) {
  const q = await daten.zuletztHinzugefuegt(s);
  return q.data?.length ? <Zuletzt reihen={q.data} /> : null;
}

async function ZuletztGewuenscht({ s }: { s: Session }) {
  const q = await daten.wuensche(s);
  return q.data?.length ? <Wuensche liste={q.data} /> : null;
}

async function Geraete({ s }: { s: Session }) {
  const q = await daten.deineGeraete(s);
  const { t } = sprache();
  if (!q.data) return <QuelleFehlt was={t.quelle.was.geraete} />;
  if (!q.data.length) return <p className="lead">{t.start.nochNichtsGeschaut}</p>;
  return <DeineGeraete geraete={q.data} />;
}

async function Kacheln({ s }: { s: Session | null }) {
  const q = s ? await daten.deineGeraete(s) : null;
  const deine = [...new Set((q?.data ?? []).map((g) => MARKEN[g.marke].anleitung).filter((x): x is string => !!x))];
  return <GeraeteKacheln deine={deine} avatar={s?.thumb} />;
}

async function Status({ links }: { links: boolean }) {
  const q = await daten.status();
  return q.data ? <StatusKarte status={q.data} vorMin={minutenSeit(q.stand)} links={links} /> : <QuelleFehlt was={sprache().t.quelle.was.status} />;
}

async function Leiste({ s }: { s: Session }) {
  const q = await daten.kennzahlen(s);
  return q.data ? <KennzahlenLeiste k={q.data} /> : null;
}

async function Zahlen({ s }: { s: Session }) {
  const [w, libs, pop] = await Promise.all([daten.wiedergaben(s), daten.bibliotheken(s), daten.beliebt(s)]);
  return (
    <>
      {w.data ? <WiedergabenKarte w={w.data} /> : <QuelleFehlt was={sprache().t.quelle.was.wiedergaben} />}
      <div style={{ marginTop: 16 }}>{libs.data ? <BibliothekenKarte libs={libs.data} /> : <QuelleFehlt was={sprache().t.quelle.was.bibliotheken} />}</div>
      {pop.data?.personen.length ? <div style={{ marginTop: 16 }}><BeliebtKarte listen={pop.data} /></div> : null}
    </>
  );
}

const HILFE_START: [HilfeBereich, typeof CirclePlay][] = [
  ["wiedergabe", CirclePlay],
  ["konto", UserRound],
  ["wuensche", HandHeart],
];

function HilfeKurz({ verfuegbar }: { verfuegbar: Dienste }) {
  const { t, locale } = sprache();
  const hilfe = hilfeSeiten(locale, verfuegbar);
  const spalten = HILFE_START.map(([b, Icon]) => [b, Icon, hilfe.filter((h) => h.bereich === b).slice(0, 4)] as const).filter(([, , l]) => l.length);
  if (!spalten.length) return null;
  return (
    <section className="sec">
      <div className="sec-head">
        <h2>{t.start.hilfe}</h2>
        <Link className="more" href="/hilfe">
          {t.start.alleFragen}
          <ChevronRight aria-hidden />
        </Link>
      </div>
      <div className="help">
        {spalten.map(([b, Icon, list]) => (
          <div className="hcol" key={b}>
            <h3>
              <Icon aria-hidden />
              {t.hilfe.bereiche[b]}
            </h3>
            {list.map((h) => (
              <Link key={h.slug} href={`/hilfe/${h.slug}`}>
                {h.titel}
                <ChevronRight aria-hidden />
              </Link>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Anzahl der Bildschirme beim letzten Besuch (Cookie `foyer-live`, vom Client geschrieben), höchstens 4; -1 (oder alt 0): lief nichts,
 * kein Platzhalter. Ohne Cookie (erster Besuch) gilt -1, denn meist läuft nichts.
 */
const liveHinweis = async () => {
  const n = parseInt((await cookies()).get("foyer-live")?.value ?? "", 10);
  return Number.isNaN(n) ? -1 : Math.min(4, Math.max(-1, n));
};

export default async function Start() {
  const { name, live: liveEinst } = instanz();
  const { t } = sprache();
  const verfuegbar = dienste();
  const s = await getSession();
  const sicht = s ? await sichtbare(s) : [];
  const hinweis = s ? await liveHinweis() : 0;
  return (
    <div className="wrap">
      {s ? (
        <Suspense fallback={<KarussellSkelett />}>
          <Neu s={s} />
        </Suspense>
      ) : (
        <section className="intro">
          <div>
            <h1>{t.start.h1(name)}</h1>
            <p>{t.start.lead}</p>
          </div>
          <div className="acts">
            <Link className="btn primary" href="/login">
              <LogIn aria-hidden />
              {t.konto.anmeldenLang}
            </Link>
            <Link className="btn soft" href="/geraete">
              <MonitorSmartphone aria-hidden />
              {t.start.geraetWaehlen}
            </Link>
          </div>
        </section>
      )}

      {s && <BetreiberHinweis ort="start" />}

      {s && liveEinst.anzeigen && (
        <Suspense fallback={<LiveSkelett streams={hinweis} />}>
          <Laeuft s={s} />
        </Suspense>
      )}

      {s && verfuegbar.seerr && (
        <Suspense fallback={<WunschSkelett />}>
          <ZuletztGewuenscht s={s} />
        </Suspense>
      )}

      {s && (
        <Suspense fallback={<ZuletztSkelett reihen={reihenplan(instanz().zuletzt.modus, sicht, s.libs)} />}>
          <ZuletztNeu s={s} />
        </Suspense>
      )}

      {s && (
        <section className="sec" id="geraete">
          <div className="sec-head">
            <h2>{t.start.deineGeraete}</h2>
          </div>
          <Suspense fallback={<GeraeteSkelett />}>
            <Geraete s={s} />
          </Suspense>
        </section>
      )}

      <section className="sec">
        <div className="sec-head">
          <h2>{t.start.anleitungen}</h2>
        </div>
        <Suspense fallback={<GeraeteKacheln />}>
          <Kacheln s={s} />
        </Suspense>
      </section>

      <HilfeKurz verfuegbar={verfuegbar} />

      {verfuegbar.kuma && (
        <section className="sec" id="status">
          <div className="sec-head">
            <h2>{t.start.status}</h2>
          </div>
          <Suspense fallback={<StatusSkelett dienste={kumaDienste().length} />}>
            <Status links={!!s} />
          </Suspense>
        </section>
      )}

      {s && (
        <section className="sec">
          <div className="sec-head">
            <h2>{t.start.inZahlen(name)}</h2>
            <Link className="more" href="/statistik">
              {t.start.zurStatistik}
              <ChevronRight aria-hidden />
            </Link>
          </div>
          <Suspense fallback={<KennzahlenSkelett />}>
            <Leiste s={s} />
          </Suspense>
          <Suspense fallback={<ZahlenSkelett sicht={sicht} />}>
            <Zahlen s={s} />
          </Suspense>
        </section>
      )}
    </div>
  );
}
