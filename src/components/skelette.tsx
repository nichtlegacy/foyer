import type { CSSProperties } from "react";
import { instanz } from "@/server/instanz";
import type { Reihenplan } from "@/lib/zuletzt";
import { sprache } from "@/server/sprache";
import s from "@/app/sammlungen/sammlungen.module.css";
import { ART } from "./arten";
import live from "./live.module.css";
import css from "./statistik/statistik.module.css";
import z from "./zuletzt.module.css";

/**
 * Ladeplatzhalter in der Form der echten Karten (gleiche Klassen, gleiche Höhen), damit beim Nachladen nichts springt.
 * Höhen je Breite stehen in globals.css (.sk-*).
 */

const Zeile = ({ w, h }: { w: string; h?: number }) => <span className="sk sk-l" style={{ width: w, height: h }} />;

export function GeraeteSkelett() {
  return (
    <div className="devs" aria-busy="true" aria-label={sprache().t.skelett.geraete}>
      <div className="dv-main sk-dv">
        <div className="dv-head">
          <span className="sk sk-plate" />
          <div style={{ flex: 1 }}>
            <Zeile w="40%" h={18} />
            <Zeile w="55%" />
          </div>
        </div>
        <Zeile w="50%" />
        <span className="sk sk-fill" />
        <Zeile w="70%" />
      </div>
      <div className="dv-list">
        {[0, 1, 2].map((i) => (
          <div className="dv" key={i}>
            <span className="sk sk-plate" />
            <div className="t">
              <Zeile w="70%" />
              <Zeile w="45%" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Kopf und eine Zeile je Dienst aus `kuma.dienste` */
export function StatusSkelett({ dienste = 3 }: { dienste?: number }) {
  return (
    <div className="status sk-status" aria-busy="true" aria-label={sprache().t.skelett.status}>
      {Array.from({ length: dienste + 1 }, (_, i) => i).map((i) => (
        <div className="sk-row" key={i}>
          <Zeile w={i ? "28%" : "45%"} h={i ? 14 : 20} />
          {i > 0 && <span className="sk sk-fill" />}
        </div>
      ))}
    </div>
  );
}

export function ZahlenSkelett({ sicht = [] }: { sicht?: readonly { typ: string }[] }) {
  // „Deine Bibliotheken“ wächst mit den Zeilen: die Bibliotheken der Person stehen vor der Abfrage fest (Filme links, Serien rechts)
  const zeilen = sicht.length ? ({ "--zf": sicht.filter((b) => b.typ === "movie").length, "--zs": sicht.filter((b) => b.typ !== "movie").length } as CSSProperties) : undefined;
  return (
    <div aria-busy="true" aria-label={sprache().t.skelett.zahlen}>
      {["sk-z1", "sk-z2"].map((c) => (
        <div className={`card sk-card ${c}`} key={c} style={c === "sk-z2" ? zeilen : undefined}>
          <Zeile w="35%" h={18} />
          <Zeile w="20%" />
          <span className="sk sk-fill" />
        </div>
      ))}
      {/* „Gerade beliebt“: gleiche Karte und gleiches Raster wie die echte (sechs Poster, die Höhe folgt der Breite) */}
      <div className="card sk-card">
        <div className="pophead">
          <span className="sk" style={{ width: 200, height: 23 }} />
          <span className="sk tabs3 sk-tabs" />
        </div>
        <div className="pops">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div className="pp" key={i}>
              <span>
                <span className="sk" style={{ aspectRatio: "2 / 3", borderRadius: 0 }} />
              </span>
              {/* Name 8 + 22 px, Zeile darunter 2 + 20 px wie `.pp b` und `.pp small` */}
              <span className="sk" style={{ width: "80%", height: 14, marginTop: 12 }} />
              <span className="sk" style={{ width: "50%", height: 12, margin: "12px 0 2px" }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Platzhalter in Form des Karussells, bis die Titel da sind */
export function KarussellSkelett() {
  return (
    <div className="hero" aria-busy="true" aria-label={sprache().t.skelett.karussell}>
      <div className="stage sk-stage">
        <div className="info">
          <div className="cover sk" />
          <div className="txt sk-txt">
            <span className="sk sk-h" />
            <span className="sk sk-l" style={{ width: "40%" }} />
            <span className="sk sk-l" style={{ width: "90%" }} />
            <span className="sk sk-btn" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Statistik „Du“: Karten in Höhe und Reihenfolge der echten (Höhen je Breite in statistik.module.css) */
export function StatistikSkelett({ server = false, tage = 30 }: { server?: boolean; tage?: 30 | 365 }) {
  return (
    <div className={css.skRoot} data-b={server ? "server" : "du"} data-t={tage} aria-busy="true" aria-label={server ? sprache().t.skelett.statistikServer : sprache().t.skelett.statistikDu}>
      <div className={`card sk-card ${css.skUeber}`}>
        <Zeile w="30%" h={18} />
        <Zeile w="20%" />
        <span className="sk sk-fill" />
      </div>
      {[css.skWann, css.skWas, css.skWie].map((c) => (
        <section className="sec" key={c}>
          <div className="sec-head">
            <span className="sk sk-l" style={{ width: 180, height: 24, margin: 0 }} />
          </div>
          <div className={`card sk-card ${c}`}>
            <Zeile w="25%" h={18} />
            <span className="sk sk-fill" />
          </div>
        </section>
      ))}
    </div>
  );
}

/** Platzhalter der Kennzahlen-Leiste: gleiche Karten, gleiche Mindesthöhe */
export function KennzahlenSkelett() {
  return (
    <div className="kz" aria-busy="true" aria-label={sprache().t.skelett.kennzahlen}>
      {[0, 1, 2, 3].map((i) => (
        <div className="card" key={i}>
          <Zeile w="50%" />
          <Zeile w="70%" h={28} />
          <Zeile w="40%" />
        </div>
      ))}
    </div>
  );
}

/**
 * „Gerade auf <Name>“: Kopfzeile mit Platz für den Zustand, dazu so viele Bildschirme, wie beim letzten Besuch liefen
 * (`foyer-live`, vom Client geschrieben; -1 = nichts, gar kein Platzhalter).
 */
export function LiveSkelett({ streams = 0 }: { streams?: number }) {
  if (streams <= 0) return null;
  const { name } = instanz();
  const { t } = sprache();
  return (
    <section className="sec" aria-busy="true" aria-label={t.live.laedt(name)}>
      <div className="sec-head">
        <h2>{t.live.titel(name)}</h2>
        <span className={live.status}>
          <i aria-hidden />
          <span className="sk" style={{ width: 104, height: 23 }} />
        </span>
      </div>
      <ul className={live.reihe}>
        {Array.from({ length: streams }, (_, i) => (
          <li key={i} className={`sk ${live.leer}`} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Posterreihe wie `Reihe` (sammlungen.module.css): gleiche Karte, Titel in zwei Zeilen (lange Titel brechen um, die Reihe ist so hoch
 * wie die höchste Karte), darunter `zeilen` kleine Zeilen (Sammlungen 1, „Zuletzt …“ 2). Zehn Karten reichen über jede Breite.
 */
export function ReiheSkelett({ zeilen = 1 }: { zeilen?: 1 | 2 }) {
  return (
    <div className={s.huelle}>
      <ul className={s.reihe}>
        {Array.from({ length: 10 }, (_, k) => (
          <li key={k} className={s.karte}>
            <span className={`sk ${s.poster}`} />
            {/* nur obere Abstände (sonst fallen Ränder zusammen): Titel 10 + 38 px, darunter Zeilen zu 24 und 22 px wie in `.titel`, `.zeile`, `.anzahl` */}
            <span className="sk" style={{ width: "80%", height: 14, marginTop: 15 }} />
            {zeilen === 1 ? (
              <span className="sk" style={{ width: "45%", height: 12, margin: "25px 0 3px" }} />
            ) : (
              <>
                <span className="sk" style={{ width: "45%", height: 12, marginTop: 26 }} />
                <span className="sk" style={{ width: "60%", height: 12, margin: "11px 0 4px" }} />
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const ICON = { movie: "filme", show: "serien" } as const;

/**
 * „Zuletzt hinzugefügt“: Überschrift und eine Reihe je Eintrag aus `reihenplan` (lib/zuletzt.ts), also so viele wie die Person Bibliotheken
 * wählen kann (leere Reihen streicht erst die Ausgabe). Im Modus `bibliotheken` steht der Name schon da, sonst „Filme“ bzw. „Serien“.
 */
export function ZuletztSkelett({ reihen }: { reihen: readonly Pick<Reihenplan, "art" | "name">[] }) {
  if (!reihen.length) return null;
  const { t } = sprache();
  return (
    <section className="sec" aria-busy="true" aria-label={t.skelett.zuletzt}>
      <div className="sec-head">
        <h2>{t.zuletzt.titel}</h2>
      </div>
      {reihen.map((r, i) => {
        const { Icon } = ART[ICON[r.art]];
        return (
          <div className={z.gruppe} key={i}>
            <div className={z.kopf}>
              <h3>
                <Icon aria-hidden />
                {r.name ?? (r.art === "movie" ? t.gemein.filme : t.gemein.serien)}
              </h3>
            </div>
            <ReiheSkelett zeilen={2} />
          </div>
        );
      })}
    </section>
  );
}

/** „Zuletzt gewünscht“ (nur mit Seerr): Überschrift und eine Reihe mit Titel, Stand und Zeit */
export function WunschSkelett() {
  const { t } = sprache();
  return (
    <section className="sec" aria-busy="true" aria-label={t.skelett.wunsch}>
      <div className="sec-head">
        <h2>{t.wuensche.titel}</h2>
      </div>
      <ReiheSkelett zeilen={2} />
    </section>
  );
}
