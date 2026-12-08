import { LogIn } from "lucide-react";
import { ICON, iconArt } from "@/components/bibliotheken-karte";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { QuelleFehlt } from "@/components/quelle-fehlt";
import type { BibliothekInfo } from "@/lib/bibliotheken";
import { zaehlText } from "@/lib/sammlungen";
import { seite } from "@/lib/seo";
import { sichtbare } from "@/server/bibliotheken";
import { instanz } from "@/server/instanz";
import type { Sammlung } from "@/lib/typen";
import * as daten from "@/server/daten";
import { getSession, type Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import s from "./sammlungen.module.css";

export const generateMetadata = (): Metadata => seite(sprache().t.sammlungen.titel, sprache().t.sammlungen.beschreibung(instanz().name));

/** So viele Sammlungen stehen sofort da (6 Reihen zu 6, 12 zu 3), der Rest hinter „Alle zeigen“ */
const SOFORT = 36;

/** Poster mit Titel und Anzahl, die Kachel `.pp` wie in „Gerade beliebt“ (globals.css) */
function Karte({ c, eager }: { c: Sammlung; eager?: boolean }) {
  const { t } = sprache();
  const anzahl = zaehlText(c.anzahl, c.typ, t);
  return (
    <a className="pp" href={c.href} target="_blank" rel="noopener" title={c.titel} aria-label={t.sammlungen.ansehen(c.titel, anzahl)}>
      <span>
        {/* eslint-disable-next-line @next/next/no-img-element -- Poster über den eigenen Bild-Proxy */}
        <img src={c.poster} alt="" width={300} height={450} loading={eager ? undefined : "lazy"} decoding="async" />
      </span>
      <b>{c.titel}</b>
      <small>{anzahl}</small>
    </a>
  );
}

/** Angemeldet: die Sammlungen einer Bibliothek als flache Liste, nach Titel sortiert (src/lib/sammlungen.ts). */
async function Liste({ session, bibliothek }: { session: Session; bibliothek: BibliothekInfo }) {
  const q = await daten.sammlungen(session, bibliothek.id);
  const { t } = sprache();
  if (!q.data) return <QuelleFehlt was={t.quelle.was.sammlungen} />;
  const liste = q.data;
  if (!liste.length) return <p className={s.leer}>{t.sammlungen.leer}</p>;
  return (
    <>
      {!q.ok && <p className={s.summe}>{t.sammlungen.veraltet}</p>}
      <section className={`sec ${s.gruppe}`} aria-labelledby="sammlungen-h">
        <div className="sec-head">
          <h2 id="sammlungen-h">{bibliothek.name}</h2>
        </div>
        <div className={`pops ${s.raster}`}>
          {liste.slice(0, SOFORT).map((c, ci) => (
            <Karte key={c.ratingKey} c={c} eager={ci < 6} />
          ))}
        </div>
        {/* Natives <details>: die Poster des Rests (loading="lazy") laden erst beim Öffnen */}
        {liste.length > SOFORT && (
          <details className={s.mehr}>
            <summary className="btn soft">{t.sammlungen.alleZeigen(liste.length)}</summary>
            <div className={`pops ${s.raster}`}>
              {liste.slice(SOFORT).map((c) => (
                <Karte key={c.ratingKey} c={c} />
              ))}
            </div>
          </details>
        )}
      </section>
    </>
  );
}

/** Eine Gruppe wie die echte (Kopf, Raster mit Titel und Anzahl unter dem Poster), damit die Fußzeile beim Laden außer Sicht bleibt */
function Skelett() {
  return (
    <div aria-busy="true" aria-label={sprache().t.sammlungen.laedt}>
      <section className={`sec ${s.gruppe}`}>
        <div className="sec-head">
          <span className="sk" style={{ width: 220, height: 28 }} />
        </div>
        <div className={`pops ${s.raster}`}>
          {Array.from({ length: 18 }, (_, k) => (
            <div className="pp" key={k}>
              <span className="sk" style={{ aspectRatio: "2 / 3" }} />
              <span className="sk" style={{ width: "80%", height: 14, marginTop: 11 }} />
              <span className="sk" style={{ width: "45%", height: 12, marginTop: 7 }} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Ausgeloggt: was Sammlungen sind, ohne Namen, Poster und Zahlen. */
function Erklaerung() {
  const { t } = sprache();
  return (
    <>
      <section className={`sec card ${s.anmelden}`}>
        <div>
          <h2>{t.sammlungen.nachAnmeldung}</h2>
          <p>{t.sammlungen.nachAnmeldungText}</p>
        </div>
        <Link className="btn primary" href="/login?next=/sammlungen">
          <LogIn aria-hidden />
          {t.konto.anmeldenLang}
        </Link>
      </section>
    </>
  );
}

/** Kacheln je Bibliothek als Links (?bereich=<Plex-ID>), damit sie ohne JavaScript gehen und sich teilen lassen */
function Bereiche({ da, erste, aktiv, zahlen }: { da: BibliothekInfo[]; erste: number; aktiv: number; zahlen?: Record<number, number | undefined> }) {
  const { t } = sprache();
  return (
    <nav className={s.bereiche} aria-label={t.sammlungen.bibliothek}>
      {da.map((b) => {
        const Icon = ICON[iconArt(b)];
        const z = zahlen?.[b.id];
        return (
          <Link key={b.id} href={b.id === erste ? "/sammlungen" : `/sammlungen?bereich=${b.id}`} aria-current={b.id === aktiv ? "page" : undefined} scroll={false}>
            <span className={s.bicon}>
              <Icon aria-hidden />
            </span>
            <span>
              <b>{b.name}</b>
              <small>{z === undefined ? "\u00a0" : t.sammlungen.anzahlSammlungen(z)}</small>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Anzahl der Sammlungen je Bibliothek (aus dem Zwischenspeicher, gleiche Quelle wie die Liste); Bibliotheken ohne Sammlungen entfallen, außer der gewählten */
async function BereicheMitZahlen({ session, da, aktiv }: { session: Session; da: BibliothekInfo[]; aktiv: number }) {
  const qs = await Promise.all(da.map((b) => daten.sammlungen(session, b.id)));
  const zahlen = Object.fromEntries(da.map((b, i) => [b.id, qs[i].data?.length]));
  return <Bereiche da={da.filter((b) => zahlen[b.id] !== 0 || b.id === aktiv)} erste={da[0].id} aktiv={aktiv} zahlen={zahlen} />;
}

export default async function Seite({ searchParams }: { searchParams: Promise<{ bereich?: string | string[] }> }) {
  const session = await getSession();
  const { t } = sprache();
  // Nur Film- und Serienbibliotheken, die die Person sieht (Musik hat keine Sammlungen auf der Seite)
  const da = session ? (await sichtbare(session)).filter((b) => b.typ !== "artist") : [];
  const gewuenscht = (await searchParams).bereich;
  const aktiv = da.find((b) => String(b.id) === gewuenscht) ?? da[0];
  const bereich = aktiv?.id;
  return (
    <div className="wrap">
      <header className="phead">
        <h1>{t.sammlungen.titel}</h1>
        <p className="lead">{session ? t.sammlungen.leadAngemeldet : t.sammlungen.leadAusgeloggt}</p>
      </header>
      {session && aktiv && bereich !== undefined ? (
        <>
          {da.length > 1 && (
            <Suspense fallback={<Bereiche da={da} erste={da[0].id} aktiv={bereich} />}>
              <BereicheMitZahlen session={session} da={da} aktiv={bereich} />
            </Suspense>
          )}
          <Suspense key={bereich} fallback={<Skelett />}>
            <Liste session={session} bibliothek={aktiv} />
          </Suspense>
        </>
      ) : session ? (
        <p className={s.leer}>{t.sammlungen.keine}</p>
      ) : (
        <Erklaerung />
      )}
    </div>
  );
}
