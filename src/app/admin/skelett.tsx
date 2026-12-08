import { sprache } from "@/server/sprache";
import s from "./admin.module.css";
import u from "./nutzer.module.css";

/** Verwaltung: Kopf und Gerüst stehen sofort, die Zahlen aus Plex und Tautulli kommen nach (Platzhalter in Höhe der Kacheln, darunter „Läuft gerade“ und „Nutzer“ mit einer Fläche über den ersten Bildschirm hinaus) */
export function StandSkelett() {
  return (
    <p className={`${s.stand} ${s.standSk}`}>
      <span className="sk" style={{ display: "inline-block", width: 280, maxWidth: "100%", height: 14, verticalAlign: "middle" }} />
    </p>
  );
}

export function AdminSkelett() {
  return (
    <div aria-busy="true" aria-label={sprache().t.admin.laedt}>
      <div className={u.zahlen}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div className={`${u.kachel} ${u.skKachel} ${i === 2 ? u.breit : ""}`} key={i}>
            <span className="sk" style={{ width: "60%", height: 14 }} />
            <span className="sk" style={{ width: "40%", height: 34 }} />
            <span className="sk" style={{ width: "50%", height: 13, marginTop: "auto" }} />
          </div>
        ))}
      </div>
      {/* Läuft gerade: ohne Stream eine Zeile (67 px mit Kopf), mit Streams wächst es; Nutzer folgt immer und ist so hoch, dass die Fußzeile außer Sicht bleibt */}
      <section className="sec">
        <div className="sec-head">
          <h2>{sprache().t.admin.laufend.titel}</h2>
        </div>
        <span className="sk" style={{ width: 200, height: 23 }} />
      </section>
      <section className="sec">
        <div className="sec-head">
          <h2>{sprache().t.admin.nutzer.titel}</h2>
        </div>
        <span className="sk sk-fill" style={{ minHeight: "70vh" }} />
      </section>
    </div>
  );
}
