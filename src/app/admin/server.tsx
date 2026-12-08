import { QuelleFehlt } from "@/components/quelle-fehlt";
import { StatusKarte } from "@/components/status";
import { relativ } from "@/lib/admin";
import { minutenSeit } from "@/lib/zeit";
import type { Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import { ICON, iconArt } from "@/components/bibliotheken-karte";
import { Plate } from "@/components/plate";
import type { AdminDaten } from "@/lib/admin";
import { MARKEN } from "@/lib/marken";
import { verwaltungServer, type ServerBibliothek } from "@/server/verwaltung-server";
import s from "./admin.module.css";
import v from "./server.module.css";

/** Verwaltung, unterer Teil: Server (Status, Plattformen) und alle Bibliotheken nach Gruppen. Laufende Streams stehen oben (laufend.tsx). */

const n = (x: number) => sprache().f.zahl(x);
const stunden = (sek: number) => {
  const { t } = sprache();
  return sek < 3600 ? t.admin.server.min(Math.max(sek ? 1 : 0, Math.round(sek / 60))) : t.admin.server.std(n(Math.round(sek / 3600)));
};
const groesse = (b: number) => {
  const { t, f } = sprache();
  return b >= 1e12 ? t.admin.server.tb(f.zahl(b / 1e12, { maximumFractionDigits: 1 })) : t.admin.server.gb(Math.round(b / 1e9));
};
const datum = (sek: number) => sprache().f.datum(sek * 1000, { day: "2-digit", month: "2-digit", year: "numeric" });


function Plattformen({ p }: { p: AdminDaten["plattformen"] }) {
  const { t } = sprache();
  const top = p.slice(0, 8);
  const summe = p.reduce((a, x) => a + x.plays, 0);
  return (
    <div className={v.karte}>
      <div className={v.kopf}>
        <h3>{t.admin.server.plattformen}</h3>
        <span>{t.admin.server.wiedergaben30}</span>
      </div>
      {top.length === 0 ? (
        <p className={s.leer}>{t.admin.server.keineWiedergaben}</p>
      ) : (
        <ul className={v.plattformen}>
          {top.map((x, i) => (
            <li key={x.marke}>
              <Plate plate={MARKEN[x.marke].plate} className={v.marke} scale={0.8} />
              <b>{x.name}</b>
              <span className={v.pspur} aria-hidden>
                <i data-top={i === 0 ? "" : undefined} style={{ width: `${Math.max(2, Math.round((x.plays / top[0].plays) * 100))}%` }} />
              </span>
              <em>
                <b>{n(x.plays)}</b> · {Math.round((x.plays / summe) * 100)} % · {stunden(x.sekunden)}
              </em>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Bestand({ b }: { b: ServerBibliothek }) {
  const { t } = sprache();
  const sv = t.admin.server;
  const einheit = b.typ === "movie" ? sv.filme : b.typ === "show" ? sv.serien : sv.kuenstler;
  return (
    <span className={v.zahl2}>
      <b>{n(b.anzahl)}</b>
      <small>{b.folgen === null ? einheit : sv.bestandMitFolgen(einheit, n(b.folgen), b.typ === "artist" ? "artist" : "andere")}</small>
    </span>
  );
}

const Neu = ({ x }: { x: number | null }) => (x === null ? <span className={s.leise}>–</span> : x === 0 ? <span className={s.leise}>0</span> : <span className={v.neu}>+{n(x)}</span>);

function Bibliotheken({ gruppen, personen, jetzt }: { gruppen: { name: string; bibliotheken: ServerBibliothek[] }[]; personen: number | null; jetzt: number }) {
  const sp = sprache();
  const { t } = sp;
  const sv = t.admin.server;
  return (
    <table className={`${s.tabelle} ${s.karten} ${v.bib}`}>
      <thead>
        <tr>
          <th scope="col">{sv.spalten.bibliothek}</th>
          <th scope="col" className={s.zahl}>
            {sv.spalten.bestand}
          </th>
          <th scope="col" className={s.zahl}>
            {sv.spalten.neu7}
          </th>
          <th scope="col" className={s.zahl}>
            {sv.spalten.neu30}
          </th>
          <th scope="col" className={s.zahl}>
            {sv.spalten.wiedergabenGesamt}
          </th>
          <th scope="col">{sv.spalten.zuletzt}</th>
          <th scope="col">{sv.spalten.zugriff}</th>
        </tr>
      </thead>
      {gruppen.map((g) => (
        <tbody key={g.name}>
          <tr className={v.gruppe}>
            <th scope="rowgroup" colSpan={7}>
              {g.name}
            </th>
          </tr>
          {g.bibliotheken.map((b) => {
            const Icon = ICON[iconArt(b)];
            const merkmale = [b.standard ? sv.standard : null, b.ausgeblendet ? sv.ausgeblendet : null, b.qualitaet, b.groesse ? groesse(b.groesse) : null].filter(Boolean);
            return (
              <tr key={b.id}>
                <th scope="row">
                  <span className={v.bibzeile}>
                    <span className={v.bibicon} aria-hidden>
                      <Icon />
                    </span>
                    <span className={v.bibname}>
                      {b.name}
                      {merkmale.length > 0 && <small>{merkmale.join(" · ")}</small>}
                    </span>
                  </span>
                </th>
                <td data-l={sv.spalten.bestand} className={s.zahl}>
                  <Bestand b={b} />
                </td>
                <td data-l={sv.spalten.neu7} className={s.zahl}>
                  <Neu x={b.neu7} />
                </td>
                <td data-l={sv.spalten.neu30} className={s.zahl}>
                  <Neu x={b.neu30} />
                </td>
                <td data-l={sv.wiedergaben} className={`${s.zahl} ${b.plays ? "" : s.leise}`}>
                  {b.plays === null ? t.gemein.keinWert : n(b.plays)}
                </td>
                <td data-l={sv.spalten.zuletzt} className={b.zuletzt ? undefined : s.leise} title={b.zuletzt ? datum(b.zuletzt) : undefined}>
                  {relativ(b.zuletzt ? b.zuletzt * 1000 : null, jetzt, sp)}
                </td>
                <td data-l={sv.spalten.zugriff}>
                  {b.zugriff === null || !personen ? (
                    <span className={s.leise}>{t.gemein.keinWert}</span>
                  ) : (
                    <span className={v.zugriff}>
                      <span aria-hidden>
                        <i style={{ width: `${Math.round((b.zugriff / personen) * 100)}%` }} />
                      </span>
                      <small>{sv.zugriffVon(n(b.zugriff), n(personen))}</small>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

export async function ServerUndBibliotheken({ session, plattformen }: { session: Session; plattformen: AdminDaten["plattformen"] }) {
  const { t } = sprache();
  const sv = t.admin.server;
  const d = await verwaltungServer(session);
  const st = d.status;
  // Ohne Kuma (oder ohne `kuma.dienste`) ist die Liste leer: dann gibt es keine Statuskarte
  const kuma = !(st.ok && st.data.dienste.length === 0);
  return (
    <>
      <section className="sec" id="server">
        <div className="sec-head">
          <h2>{sv.titel}</h2>
          <p>{kuma ? sv.mitStatus : sv.ohneStatus}</p>
        </div>
        {d.ausfaelle.length > 0 && (
          <div className={`${s.ausfall} ${v.ausfall}`} role="status">
            <b>{t.admin.ausfallTitel}</b>{t.admin.ausfallText}
            <ul>
              {d.ausfaelle.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}
        {kuma && (st.data ? <StatusKarte status={st.data} vorMin={minutenSeit(st.stand)} ausfuehrlich /> : <QuelleFehlt was={t.quelle.was.status} />)}
        <div className={v.duo}>
          <Plattformen p={plattformen} />
        </div>
      </section>

      <section className="sec" id="bibliotheken">
        <div className="sec-head">
          <h2>{sv.bibliotheken}</h2>
          <p>{sv.bibliothekenText}</p>
        </div>
        {d.gruppen.length === 0 ? <p className={s.leer}>{sv.keineBibliotheken}</p> : <Bibliotheken gruppen={d.gruppen} personen={d.personen} jetzt={Date.parse(d.stand)} />}
      </section>
    </>
  );
}
