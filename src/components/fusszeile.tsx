import { ArrowUpRight, ChevronRight, Server } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { bekanntesZeichen } from "@/lib/status";
import type { Quelle, Status } from "@/lib/typen";
import * as daten from "@/server/daten";
import { dienste } from "@/server/dienste";
import { instanz } from "@/server/instanz";
import { kumaDienste } from "@/server/kuma";
import { sprache } from "@/server/sprache";
import css from "./fusszeile.module.css";
import { Markenzeichen } from "@/components/markenzeichen";
import { Wortmarke } from "@/components/wortmarke";

/** Markenzeichen der Karte: plex und seerr aus public/marken, tautulli aus public/marken/dienste, sonst ein neutrales Symbol */
const markeVon = (zeichen: string | undefined) => (zeichen === "plex" || zeichen === "seerr" ? `/marken/${zeichen}.svg` : bekanntesZeichen(zeichen) ? `/marken/dienste/${zeichen}.svg` : null);

type Lage = "laedt" | "up" | "down" | "unklar";

/** Lage je Dienst (Monitor-ID): nur aktuelle Daten zählen, ein fehlender, veralteter oder unbekannter Wert heißt „unklar“, nie „läuft“. */
function lageVon(q: Quelle<Status> | undefined): (id: string) => Lage {
  if (!q) return () => "laedt";
  return (id) => {
    const a = q.ok ? q.data.dienste.find((d) => d.id === id)?.aktuell : undefined;
    return a === "up" || a === "down" ? a : "unklar";
  };
}

/** Absolute Uhrzeit statt „vor x Min.“: das Layout bleibt beim Navigieren stehen, eine relative Angabe würde veralten. */
const uhrzeit = (iso: string) => sprache().f.datum(iso, { hour: "2-digit", minute: "2-digit" });

/** Dienste mit Markenzeichen und Punkt am Zeichen. Bei Störung sagt die Karte es auch in Worten. Die Links gehen schon beim Laden. */
function Dienste({ q }: { q?: Quelle<Status> }) {
  const { t } = sprache();
  const lage = lageVon(q);
  return (
    <ul className={css.dienste}>
      {kumaDienste().filter((d) => d.url).map((d) => {
        const l = lage(d.id);
        const marke = markeVon(d.zeichen);
        return (
          <li key={d.id}>
            <a href={d.url} target="_blank" rel="noopener">
              <span className={css.zeichen}>
                {/* eslint-disable-next-line @next/next/no-img-element -- kleines SVG-Markenzeichen */}
                {marke ? <img src={marke} alt="" width={24} height={24} /> : <Server className={css.neutral} aria-hidden />}
                <span className={css.punkt} data-lage={l} aria-hidden="true" />
              </span>
              <span className={css.name}>
                <b>{d.name}</b>
                <span className="sr">: </span>
                <small data-lage={l}>{l === "down" ? t.fuss.gestoert : d.beschreibung}</small>
              </span>
              <ArrowUpRight aria-hidden />
              <span className="sr">
                {t.fuss.vorlesen[l]}, {t.fuss.neuerTab}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Ein Satz zum Zustand der Dienste, Link zur Statuskarte. Kurz genug für eine Zeile, der Platzhalter hat dieselbe Höhe. */
function Zeile({ q }: { q?: Quelle<Status> }) {
  const { t } = sprache();
  const lage = lageVon(q);
  const je = kumaDienste().map((d) => ({ name: d.name, l: lage(d.id) }));
  const down = je.filter((x) => x.l === "down");
  const gesamt: Lage = !q ? "laedt" : down.length ? "down" : je.every((x) => x.l === "up") ? "up" : "unklar";
  const satz = !q
    ? null
    : down.length === 1
      ? t.fuss.stoerungBei(down[0].name)
      : down.length
        ? t.fuss.stoerungBeiN(down.length)
        : gesamt === "up"
          ? t.fuss.alleLaufen
          : t.fuss.nichtAbrufbar;
  return (
    <Link className={css.zeile} href="/#status" aria-busy={!q}>
      <span className={`${css.punkt} ${css.gross}${!q ? " sk" : ""}`} data-lage={gesamt} aria-hidden="true" />
      {satz ? (
        <>
          <b>{satz}</b>
          {q?.stand && <span>{q.ok ? t.fuss.geprueft : t.fuss.zuletzt} {uhrzeit(q.stand)}</span>}
          <ChevronRight aria-hidden />
        </>
      ) : (
        <>
          <span className={`sk ${css.balken}`} aria-hidden="true" />
          <span className="sr">{t.fuss.statusLaedt}</span>
        </>
      )}
    </Link>
  );
}

async function ZeileLive({ q }: { q: Promise<Quelle<Status>> }) {
  return <Zeile q={await q} />;
}

async function DiensteLive({ q }: { q: Promise<Quelle<Status>> }) {
  return <Dienste q={await q} />;
}

/**
 * Fußzeile aller Seiten (außer Onboarding, dort blendet willkommen.module.css sie aus).
 * Der Status kommt als ein Abruf, beide Teile warten auf dasselbe Versprechen. Ohne Kuma (oder ohne `kuma.dienste`) gibt es weder Satz noch Dienste.
 */
export function Fusszeile({ angemeldet }: { angemeldet: boolean }) {
  const kuma = dienste().kuma;
  const q = kuma ? daten.status() : null;
  const { name } = instanz();
  const { t } = sprache();
  return (
    <footer className={css.fuss}>
      <div className={`wrap ${css.raster}`}>
        <div className={css.marke}>
          <Link className="brand" href="/">
            <span className="mark">
              <Markenzeichen />
            </span>
            <Wortmarke name={name} />
          </Link>
          <p>{t.fuss.untertitel}</p>
          {q && (
            <Suspense fallback={<Zeile />}>
              <ZeileLive q={q} />
            </Suspense>
          )}
        </div>
        {/* Die Links zu den Diensten aus `kuma.dienste` nur angemeldet; ausgeloggt bleibt der Satz zum Status */}
        {q && angemeldet && (
          <nav className={css.rechts} aria-labelledby="fuss-dienste">
            <h2 id="fuss-dienste">{t.fuss.dienste}</h2>
            <Suspense fallback={<Dienste />}>
              <DiensteLive q={q} />
            </Suspense>
          </nav>
        )}
      </div>
    </footer>
  );
}
