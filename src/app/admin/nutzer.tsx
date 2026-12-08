import { Film, Tv } from "lucide-react";
import { dauerText, relativ, teileFreigaben, type AdminDaten, type AdminPerson, type Zuletzt } from "@/lib/admin";
import { MARKEN } from "@/lib/marken";
import { Plate } from "@/components/plate";
import { sprache } from "@/server/sprache";
import { Bild } from "./bild";
import s from "./admin.module.css";
import u from "./nutzer.module.css";

/** Verwaltung, Teil Überblick, Nutzer und Aktivität. Alles hier ist schon für den Admin gefiltert (src/server/verwaltung.ts). */

const zeitpunkt = (ms: number) => {
  const { f } = sprache();
  return `${f.datum(ms, { day: "2-digit", month: "2-digit", year: "numeric" })}, ${f.datum(ms, { hour: "2-digit", minute: "2-digit" })}`;
};

/** Relative Zeit, der genaue Zeitpunkt steht im Tooltip */
function Wann({ ms, jetzt }: { ms: number | null; jetzt: number }) {
  const sp = sprache();
  if (ms === null) return <span className={s.leise}>{sp.t.admin.relativ.nie}</span>;
  return (
    <time dateTime={new Date(ms).toISOString()} title={zeitpunkt(ms)}>
      {relativ(ms, jetzt, sp)}
    </time>
  );
}

const initialen = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

export function Person({ p }: { p: AdminPerson }) {
  return (
    <span className={u.person}>
      <span className={u.bild} aria-hidden>
        {initialen(p.name)}
        {p.avatar && <Bild src={`/img/avatar/${p.id}`} />}
      </span>
      <span className={u.namen}>
        <span className={u.name}>{p.name}</span>
        {p.benutzername && <span className={u.benutzer}>{p.benutzername}</span>}
      </span>
    </span>
  );
}

// --- Überblick -------------------------------------------------------------------

export function Kennzahlen({ d }: { d: AdminDaten }) {
  const { t, f } = sprache();
  const n = f.zahl;
  const k = t.admin.kennzahlen;
  const alle = d.personen.length;
  const hatAkt = d.personen.every((p) => p.aktivitaet);
  const aktiv = d.personen.filter((p) => (p.aktivitaet?.plays ?? 0) > 0).length;
  const fertig = d.personen.filter((p) => p.onboarding.art === "fertig").length;
  const mitten = d.personen.filter((p) => p.onboarding.art === "schritt" || p.onboarding.art === "offen").length;
  const nie = d.personen.filter((p) => p.onboarding.art === "nie").length;
  const tage = d.proTag30;
  const max = tage ? Math.max(...tage, 1) : 1;
  return (
    <div className={u.zahlen}>
      <div className={u.kachel}>
        <span className={u.label}>{k.streamsJetzt}</span>
        <b className={u.wert}>{d.streams === null ? t.gemein.keinWert : n(d.streams)}</b>
        {d.streams !== null && <span className={d.streams > 0 ? `${u.klein} ${u.live}` : u.klein}>{d.streams > 0 ? k.laeuft : k.ruhig}</span>}
      </div>
      <div className={u.kachel}>
        <span className={u.label}>{k.aktiv30}</span>
        <b className={u.wert}>
          {hatAkt ? n(aktiv) : t.gemein.keinWert}
          <small>{k.von(n(alle))}</small>
        </b>
        {hatAkt && alle > 0 && (
          <span className={u.meter} role="img" aria-label={k.aktivMeter(aktiv, alle)}>
            <i style={{ width: `${+((aktiv / alle) * 100).toFixed(2)}%` }} />
          </span>
        )}
      </div>
      <div className={`${u.kachel} ${u.breit}`}>
        <div className={u.zeile}>
          <div>
            <span className={u.label}>{k.wiedergaben30}</span>
            <b className={u.wert}>{d.wiedergaben30 === null ? t.gemein.keinWert : n(d.wiedergaben30)}</b>
            {d.wiedergaben30 !== null && <span className={u.klein}>{k.imSchnitt(n(Math.round(d.wiedergaben30 / 30)))}</span>}
          </div>
          {tage && (
            <span className={u.tage} role="img" aria-label={k.tage(max, tage.at(-1))}>
              {tage.map((v, i) => (
                <i key={i} className={i === tage.length - 1 ? u.heute : undefined} style={{ height: `${+Math.max(4, (v / max) * 100).toFixed(2)}%` }} />
              ))}
            </span>
          )}
        </div>
      </div>
      <div className={u.kachel}>
        <span className={u.label}>{k.zeit30}</span>
        <b className={u.wert}>{d.sekunden30 === null ? t.gemein.keinWert : dauerText(d.sekunden30, t)}</b>
        {d.sekunden30 !== null && aktiv > 0 && <span className={u.klein}>{k.jeAktive(dauerText(d.sekunden30 / aktiv, t))}</span>}
      </div>
      <div className={u.kachel}>
        <span className={u.label}>{k.guideEingerichtet}</span>
        <b className={u.wert}>
          {n(fertig)}
          <small>{k.von(n(alle))}</small>
        </b>
        <span className={u.klein}>{k.offen(n(mitten), n(nie))}</span>
      </div>
    </div>
  );
}

// --- Nutzer ----------------------------------------------------------------------

/** Die Standard-Bibliotheken (`standard` in foyer.yaml) fasst ein Eintrag zusammen, alle anderen stehen einzeln */
function Freigaben({ libs, standard: standardIds }: { libs: AdminPerson["bibliotheken"]; standard: number[] }) {
  const { t } = sprache();
  if (libs === "alle")
    return (
      <span className={u.chips}>
        <span className={`${u.chip} ${u.alle}`}>{t.admin.tabelle.alle}</span>
      </span>
    );
  if (libs.length === 0) return <span className={s.leise}>{t.admin.tabelle.keine}</span>;
  const { standard, rest } = teileFreigaben(libs, standardIds);
  return (
    <span className={u.chips}>
      {standard.length > 0 && (
        <span className={u.chip} title={standard.map((l) => l.name).join(", ")}>
          {t.admin.tabelle.standard}
        </span>
      )}
      {rest.map((l) => (
        <span key={l.id} className={u.chip}>
          {l.name}
        </span>
      ))}
    </span>
  );
}

function Was({ z }: { z: Zuletzt }) {
  const Icon = z.folge ? Tv : Film;
  return (
    <span className={u.was}>
      <span className={u.poster} aria-hidden>
        <Icon size={16} strokeWidth={1.75} />
        {z.poster && <Bild src={`/img/${z.poster}/poster?w=150`} />}
      </span>
      <span className={u.titel}>
        <b title={z.titel}>{z.titel}</b>
        {z.folge && <small title={z.folge}>{z.folge}</small>}
      </span>
    </span>
  );
}

function Geraet({ z }: { z: Zuletzt }) {
  return (
    <span className={u.geraet}>
      <Plate plate={MARKEN[z.marke].plate} scale={0.7} className={u.plate} />
      <span className={u.titel}>
        <b>{z.geraet}</b>
        {z.player && z.player !== z.geraet && <small>{z.player}</small>}
      </span>
    </span>
  );
}

function Guide({ p, jetzt }: { p: AdminPerson; jetzt: number }) {
  const { t } = sprache();
  const art = p.onboarding.art;
  return (
    <span className={u.titel}>
      <span className={art === "fertig" ? s["stand-ok"] : art === "schritt" ? s["stand-schritt"] : s["stand-leise"]}>{p.onboarding.text}</span>
      {p.letzterLogin && (
        <small title={p.geraete.join(", ") || undefined}>
          {t.admin.tabelle.zuletztWann}<Wann ms={Date.parse(p.letzterLogin)} jetzt={jetzt} />
          {p.geraete.length > 0 && ` · ${p.geraete.join(", ")}`}
        </small>
      )}
    </span>
  );
}

export function NutzerTabelle({ personen, standard, jetzt }: { personen: AdminPerson[]; standard: number[]; jetzt: number }) {
  const { t, f } = sprache();
  const tb = t.admin.tabelle;
  const sortiert = [...personen].sort((a, b) => (b.zuletzt?.zeit ?? -1) - (a.zuletzt?.zeit ?? -1) || f.vergleich(a.name, b.name, { sensitivity: "base" }));
  return (
    <table className={`${s.tabelle} ${s.karten} ${u.nutzer}`}>
      <thead>
        <tr>
          <th scope="col">{tb.person}</th>
          <th scope="col">{tb.zuletzt}</th>
          <th scope="col">{tb.gesehen}</th>
          <th scope="col">{tb.geraet}</th>
          <th scope="col">{tb.bibliotheken}</th>
          <th scope="col">{tb.guide}</th>
        </tr>
      </thead>
      <tbody>
        {sortiert.map((p) => {
          const z = p.zuletzt;
          return (
            <tr key={p.id}>
              <th scope="row">
                <Person p={p} />
              </th>
              <td data-l={tb.zuletzt} className={u.wann}>
                <Wann ms={z ? z.zeit * 1000 : null} jetzt={jetzt} />
              </td>
              <td data-l={tb.gesehen} className={`${s.breit} ${u.ohneLabel}`}>
                {z ? <Was z={z} /> : <span className={s.leise}>{tb.nochNichts}</span>}
              </td>
              <td data-l={tb.geraet} className={z ? undefined : s.leise}>
                {z ? <Geraet z={z} /> : t.gemein.keinWert}
              </td>
              <td data-l={tb.bibliotheken}>
                <Freigaben libs={p.bibliotheken} standard={standard} />
              </td>
              <td data-l={tb.guide} className={s.breit}>
                <Guide p={p} jetzt={jetzt} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// --- Aktivität -------------------------------------------------------------------

function Art({ p }: { p: AdminPerson }) {
  const { t } = sprache();
  const tb = t.admin.tabelle;
  const a = p.aktivitaet;
  if (!a || a.plays === 0) return <span className={s.leise}>{tb.keineWiedergaben}</span>;
  return (
    <span className={s.art}>
      <span className={s.balken} role="img" aria-label={tb.artLesen(a.direktPlay, a.direktStream, a.umwandlung)}>
        {a.direktPlay > 0 && <i className={s.dp} style={{ flex: a.direktPlay }} />}
        {a.direktStream > 0 && <i className={s.ds} style={{ flex: a.direktStream }} />}
        {a.umwandlung > 0 && <i className={s.um} style={{ flex: a.umwandlung }} />}
      </span>
      <small className={s.artLegende}>
        {(
          [
            [s.dp, tb.direkt, a.direktPlay],
            [s.ds, tb.directStream, a.direktStream],
            [s.um, tb.umgewandelt, a.umwandlung],
          ] as const
        )
          .filter(([, , v]) => v > 0)
          .map(([k, name, v]) => (
            <span key={name}>
              <i className={k} aria-hidden />
              {v} % {name}
            </span>
          ))}
      </small>
    </span>
  );
}

export function AktivitaetsTabelle({ personen, jetzt }: { personen: AdminPerson[]; jetzt: number }) {
  const { t, f } = sprache();
  const tb = t.admin.tabelle;
  const n = f.zahl;
  const sortiert = [...personen].sort((a, b) => (b.aktivitaet?.plays ?? 0) - (a.aktivitaet?.plays ?? 0) || (b.zuletztGesehen ?? 0) - (a.zuletztGesehen ?? 0) || f.vergleich(a.name, b.name));
  return (
    <table className={`${s.tabelle} ${s.karten}`}>
      <thead>
        <tr>
          <th scope="col">{tb.person}</th>
          <th scope="col" className={s.zahl}>
            {tb.wiedergaben}
          </th>
          <th scope="col" className={s.zahl}>
            {tb.zeit}
          </th>
          <th scope="col" className={s.zahl}>
            {tb.seitBeginn}
          </th>
          <th scope="col">{tb.zuletztGesehen}</th>
          <th scope="col">{tb.meistgenutzt}</th>
          <th scope="col">{tb.wiedergabeart}</th>
        </tr>
      </thead>
      <tbody>
        {sortiert.map((p) => {
          const a = p.aktivitaet;
          const ruhend = !a || a.plays === 0;
          return (
            <tr key={p.id} className={ruhend ? s.ruhend : undefined}>
              <th scope="row">
                <Person p={p} />
              </th>
              <td data-l={tb.wiedergaben30} className={s.zahl}>
                {a ? n(a.plays) : t.gemein.keinWert}
              </td>
              <td data-l={tb.zeit30} className={s.zahl}>
                {a ? (a.sekunden ? dauerText(a.sekunden, t) : t.gemein.keinWert) : t.gemein.keinWert}
              </td>
              <td data-l={tb.seitBeginn} className={s.zahl} title={p.gesamt ? tb.wiedergabenGesamt(n(p.gesamt.plays)) : undefined}>
                {p.gesamt ? (
                  <span className={u.gesamt}>
                    {p.gesamt.sekunden ? dauerText(p.gesamt.sekunden, t) : t.gemein.keinWert}
                    <small>{tb.wiedergabenGesamt(n(p.gesamt.plays))}</small>
                  </span>
                ) : (
                  t.gemein.keinWert
                )}
              </td>
              <td data-l={tb.zuletztGesehen}>
                <Wann ms={p.zuletztGesehen === null ? null : p.zuletztGesehen * 1000} jetzt={jetzt} />
              </td>
              <td data-l={tb.meistgenutzt}>{a && a.plattformen.length ? a.plattformen.slice(0, 2).map((x) => x.name).join(", ") : <span className={s.leise}>{tb.keine}</span>}</td>
              <td data-l={tb.wiedergabeart} className={s.breit}>
                <Art p={p} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
