import { Film, Tv } from "lucide-react";
import { Plate } from "@/components/plate";
import { MARKEN } from "@/lib/marken";
import type { ServerJetzt, ServerStream } from "@/server/verwaltung-server";
import { sprache } from "@/server/sprache";
import s from "./admin.module.css";
import { Bild } from "./bild";
import l from "./laufend.module.css";
import v from "./server.module.css";

/** Verwaltung, Kopf: was gerade läuft, je Stream eine Karte mit Titel, Person, Gerät, Bibliothek und Technik. */

const mbit = (kbit: number) => {
  const { t, f } = sprache();
  return t.admin.laufend.mbit(f.zahl(kbit / 1000, { maximumFractionDigits: 1 }));
};
const zeit = (ms: number) => {
  const t = Math.round(ms / 1000);
  const [h, m, sek] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sek).padStart(2, "0")}` : `${m}:${String(sek).padStart(2, "0")}`;
};

/** Farbklasse je Art der Wiedergabe (Namen im Wörterbuch: admin.laufend.art) */
const ART: Record<string, string> = { "direct play": v.dp, copy: v.ds, transcode: v.um };
const spur = (a: string) => sprache().t.admin.laufend.spur[a] ?? "";

function Liste({ titel, zeilen }: { titel: string; zeilen: [string, string, string?][] }) {
  return (
    <div>
      <h4 className={l.spalte}>{titel}</h4>
      <dl className={l.technik}>
      {zeilen
        .filter(([, wert]) => wert)
        .map(([name, wert, hinweis]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {wert}
              {hinweis && <span className={l.leise}> · {hinweis}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Stream({ x }: { x: ServerStream }) {
  const { t } = sprache();
  const lf = t.admin.laufend;
  const art = lf.art[x.art] ?? (x.art || t.admin.unbekannt);
  const klasse = ART[x.art] ?? v.ds;
  const Icon = x.serie ? Tv : Film;
  const technik: [string, string, string?][] = [
    [lf.aufloesung, x.aufloesung],
    [lf.bild, x.bild, [spur(x.bildArt), x.bildArt === "transcode" && x.hardware ? lf.hardware : ""].filter(Boolean).join(", ")],
    [lf.ton, x.ton, spur(x.tonArt)],
    [lf.untertitel, x.eingebrannt ? lf.eingebrannt : ""],
    [lf.container, x.container],
  ];
  const verbindung: [string, string, string?][] = [
    [lf.bitrate, x.bitrateStream !== null ? mbit(x.bitrateStream) : "", x.bitrateQuelle !== null && x.bitrateQuelle !== x.bitrateStream ? lf.datei(mbit(x.bitrateQuelle)) : ""],
    [lf.qualitaet, x.profil],
    [lf.netz, [x.extern ? lf.unterwegs : lf.heimnetz, x.relay ? lf.relay : ""].filter(Boolean).join(", "), x.sicher ? lf.verschluesselt : lf.unverschluesselt],
    [lf.ip, x.ip],
    [lf.app, x.app],
  ];
  return (
    <li className={l.karte} data-pause={x.pausiert ? "" : undefined}>
      {x.poster !== null && <Bild className={l.banner} src={`/img/${x.poster}/art?w=1280`} />}
      <div className={l.kopf}>
        <span className={l.poster} aria-hidden>
          <Icon size={20} strokeWidth={1.75} />
          {x.poster !== null && <Bild src={`/img/${x.poster}/poster?w=300`} />}
        </span>
        <div className={l.was}>
          <b>{x.serie || x.titel}</b>
          <small>{[x.zusatz, x.serie ? x.titel : ""].filter(Boolean).join(" · ")}</small>
          <small className={l.wer}>
            {x.person} · {x.bibliothek}
          </small>
          <span className={l.geraet}>
            <Plate plate={MARKEN[x.marke].plate} scale={0.6} className={l.plate} />
            <span>{x.geraet}</span>
          </span>
        </div>
        <span className={`${v.art} ${klasse}`}>{art}</span>
      </div>
      <div className={l.daten}>
        <Liste titel={lf.wiedergabe} zeilen={technik} />
        <Liste titel={lf.verbindung} zeilen={verbindung} />
      </div>
      <div className={v.verlauf}>
        <span className={`${v.leiste} ${x.pausiert ? v.pause : ""}`} role="progressbar" aria-valuenow={x.fortschritt} aria-valuemin={0} aria-valuemax={100} aria-label={lf.prozent(x.titel, x.fortschritt)}>
          <i style={{ width: `${x.fortschritt}%` }} />
        </span>
        <small>
          {x.pausiert ? lf.pausiert : ""}
          {x.position !== null && x.dauer ? lf.positionVon(zeit(x.position), zeit(x.dauer)) : `${x.fortschritt} %`}
        </small>
      </div>
    </li>
  );
}

export function Laufend({ j }: { j: ServerJetzt | null }) {
  const lf = sprache().t.admin.laufend;
  const anzahl = j?.streams.length ?? 0;
  return (
    <section className="sec" id="laeuft">
      <div className="sec-head">
        <h2>{lf.titel}</h2>
        <p>{j ? `${lf.streams(anzahl)}${j.bandbreite ? ` · ${mbit(j.bandbreite)}` : ""}, ${lf.ausTautulli}` : lf.ausTautulli}</p>
      </div>
      {!j ? (
        <p className={s.leer}>{lf.tautulliAntwortetNicht}</p>
      ) : anzahl === 0 ? (
        <p className={s.leer}>{lf.niemand}</p>
      ) : (
        <ul className={l.liste}>
          {j.streams.map((x, i) => (
            <Stream key={i} x={x} />
          ))}
        </ul>
      )}
    </section>
  );
}
