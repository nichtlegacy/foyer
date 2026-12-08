import { ChevronRight, Shield } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GeraeteKacheln } from "@/components/geraete-kacheln";
import { kacheln } from "@/content/geraete";
import type { Kategorie } from "@/lib/geraete";
import { MARKEN } from "@/lib/marken";
import { seite } from "@/lib/seo";
import * as daten from "@/server/daten";
import { getSession, type Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import css from "./geraete.module.css";

export const generateMetadata = (): Metadata => seite(sprache().t.geraete.titel, sprache().t.geraete.beschreibung);

/** Gruppen auf der Seite: erst die Geräte, dann die anderen Apps getrennt */
const GRUPPEN: { id: "fernseher" | "handy" | "konsoleRechner" | "apps"; kategorien: Kategorie[] }[] = [
  { id: "fernseher", kategorien: ["fernseher"] },
  { id: "handy", kategorien: ["handy"] },
  { id: "konsoleRechner", kategorien: ["konsole", "rechner"] },
  { id: "apps", kategorien: ["apps"] },
];

function Gruppen({ deine = [], avatar }: { deine?: string[]; avatar?: string }) {
  const { t, locale } = sprache();
  const gruppe = (g: (typeof GRUPPEN)[number]) => (
    <section key={g.id} className={`sec ${css.gruppe}`}>
      <div className={css.kopf}>
        <h2>{t.geraete.gruppen[g.id].titel}</h2>
        <p>{t.geraete.gruppen[g.id].text}</p>
      </div>
      <GeraeteKacheln liste={kacheln(locale).filter((k) => g.kategorien.includes(k.kategorie))} deine={deine} avatar={avatar} />
    </section>
  );
  // Handy und Konsole haben je zwei Kacheln: am Rechner nebeneinander statt halb leerer Zeilen
  return (
    <>
      {gruppe(GRUPPEN[0])}
      <div className={css.paar}>
        {gruppe(GRUPPEN[1])}
        {gruppe(GRUPPEN[2])}
      </div>
      {gruppe(GRUPPEN[3])}
    </>
  );
}

/** Angemeldet: Geräte, mit denen die Person schaut, bekommen das Abzeichen „Dein Gerät“ */
async function MitDeinen({ s }: { s: Session }) {
  const q = await daten.deineGeraete(s);
  const deine = [...new Set((q.data ?? []).map((g) => MARKEN[g.marke].anleitung).filter((x): x is string => !!x))];
  return <Gruppen deine={deine} avatar={s.thumb} />;
}

export default async function Geraete() {
  const s = await getSession();
  const { t } = sprache();
  return (
    <div className="wrap">
      <header className="phead">
        <h1>{t.geraete.titel}</h1>
        <p className="lead">{t.geraete.lead}</p>
        <p className={css.tipp}>{t.geraete.tipp}</p>
      </header>
      {s ? (
        <Suspense fallback={<Gruppen />}>
          <MitDeinen s={s} />
        </Suspense>
      ) : (
        <Gruppen />
      )}
      <Link className={css.privat} href="/geraete/privatsphaere">
        <span className={css.privatIcon}>
          <Shield aria-hidden />
        </span>
        <span>
          <b>{t.geraete.privatsphaere.titel}</b>
          <small>{t.geraete.privatsphaere.text}</small>
        </span>
        <ChevronRight aria-hidden className={css.pfeil} />
      </Link>
    </div>
  );
}
