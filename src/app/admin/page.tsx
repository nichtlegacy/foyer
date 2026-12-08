import type { Metadata } from "next";
import { cache, Suspense } from "react";
import type { AdminDaten } from "@/lib/admin";
import { seite } from "@/lib/seo";
import { instanz } from "@/server/instanz";
import { verlangeAdmin } from "@/server/admin-zugriff";
import type { Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import { verwaltung } from "@/server/verwaltung";
import { laufendeStreams } from "@/server/verwaltung-server";
import s from "./admin.module.css";
import { Laufend } from "./laufend";
import { Reiter } from "./reiter";
import { AktivitaetsTabelle, Kennzahlen, NutzerTabelle } from "./nutzer";
import { ServerUndBibliotheken } from "./server";
import { AdminSkelett, StandSkelett } from "./skelett";

export const generateMetadata = (): Metadata => seite(sprache().t.admin.titel, sprache().t.admin.beschreibung(instanz().name));

const datum = (iso: string) => sprache().f.datum(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
const uhr = (iso: string) => sprache().f.datum(iso, { hour: "2-digit", minute: "2-digit" });

function Hinweise({ d }: { d: AdminDaten }) {
  if (d.ausfaelle.length === 0) return null;
  const { t } = sprache();
  return (
    <div className={s.ausfall} role="status">
      <b>{t.admin.ausfallTitel}</b>{t.admin.ausfallText}
      <ul>
        {d.ausfaelle.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </div>
  );
}

/** Je Anfrage einmal: Standzeile und Inhalt teilen sich die Abfragen */
const quellen = cache((session: Session) => Promise.all([verwaltung(session), laufendeStreams()]));

async function Stand({ session }: { session: Session }) {
  const [d] = await quellen(session);
  return (
    <p className={s.stand}>
      {sprache().t.admin.stand(datum(d.stand), uhr(d.stand))}
    </p>
  );
}

async function Inhalt({ session }: { session: Session }) {
  const [d, laufend] = await quellen(session);
  const jetzt = Date.parse(d.stand);
  const { t } = sprache();
  return (
    <>
      <Hinweise d={d} />
      <Kennzahlen d={d} />
      <Laufend j={laufend} />

      <section className="sec" id="nutzer">
        <div className="sec-head">
          <h2>{t.admin.nutzer.titel}</h2>
          <p>{t.admin.nutzer.text}</p>
        </div>
        {d.personen.length === 0 ? <p className={s.leer}>{t.admin.nutzer.keine}</p> : <NutzerTabelle personen={d.personen} standard={d.standard} jetzt={jetzt} />}
      </section>

      <section className="sec" id="aktivitaet">
        <div className="sec-head">
          <h2>{t.admin.aktivitaet.titel}</h2>
          <p>{t.admin.aktivitaet.text}</p>
        </div>
        {d.personen.length > 0 && <AktivitaetsTabelle personen={d.personen} jetzt={jetzt} />}
      </section>

      <ServerUndBibliotheken session={session} plattformen={d.plattformen} />
    </>
  );
}

/**
 * Verwaltung: nur lesend, nur für den Owner (docs/onboarding.md → Security). Alle anderen bekommen 404.
 * Die Seite rendert pro Anfrage; die Quellen haben ihren eigenen Zwischenspeicher (src/server/verwaltung.ts).
 * Kopf und Gerüst kommen sofort, die Zahlen streamen nach.
 */
export default async function AdminSeite() {
  const session = await verlangeAdmin();
  const { t } = sprache();
  return (
    <div className="wrap">
      <header className={`phead ${s.kopf}`}>
        <h1>{t.admin.titel}</h1>
        <p className="lead">{t.admin.lead}</p>
        <Reiter aktiv="uebersicht" />
        <Suspense fallback={<StandSkelett />}>
          <Stand session={session} />
        </Suspense>
      </header>
      <Suspense fallback={<AdminSkelett />}>
        <Inhalt session={session} />
      </Suspense>
    </div>
  );
}
