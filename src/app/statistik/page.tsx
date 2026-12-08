import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { QuelleFehlt } from "@/components/quelle-fehlt";
import { StatistikSkelett } from "@/components/skelette";
import { Du } from "@/components/statistik/du";
import { Umschalter } from "@/components/statistik/teile";
import { seite } from "@/lib/seo";
import * as daten from "@/server/daten";
import { getSession, type Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import css from "@/components/statistik/statistik.module.css";

export const generateMetadata = (): Metadata => seite(sprache().t.statistik.titel);

async function DuDaten({ s, tage, server }: { s: Session; tage: 30 | 365; server: boolean }) {
  const q = await daten.statistikDu(s, tage, server ? "server" : "du");
  return q.data ? <Du s={q.data} server={server} /> : <QuelleFehlt was={server ? sprache().t.quelle.was.statistikServer : sprache().t.quelle.was.statistikDu} />;
}

/**
 * Nur angemeldet: ausgeloggt gibt es keinen Inhalt, sondern die Anmeldung. Der Zeitraum steht in der Adresse,
 * die Person kommt immer aus der Sitzung (ein `user_id` in der Adresse wird nicht gelesen).
 */
export default async function Statistik({ searchParams }: { searchParams: Promise<{ zeitraum?: string | string[]; bereich?: string | string[] }> }) {
  const s = await getSession();
  if (!s) redirect("/login?next=%2Fstatistik");
  const { t } = sprache();
  const q = await searchParams;
  const tage = q.zeitraum === "365" ? 365 : 30;
  const server = q.bereich === "server";
  const adresse = (b: boolean, t: number) => {
    const p = new URLSearchParams();
    if (b) p.set("bereich", "server");
    if (t === 365) p.set("zeitraum", "365");
    return p.size ? `/statistik?${p}` : "/statistik";
  };
  return (
    <div className="wrap">
      <header className="phead">
        <h1>{t.statistik.titel}</h1>
        <p className="lead">{server ? t.statistik.leadServer : t.statistik.leadDu}</p>
      </header>
      <div className={css.steuerung}>
        <Umschalter
          label={t.statistik.bereich}
          optionen={[
            { href: adresse(false, tage), text: t.statistik.du, aktiv: !server },
            { href: adresse(true, tage), text: t.statistik.server, aktiv: server },
          ]}
        />
        <Umschalter
          label={t.statistik.zeitraum}
          optionen={[
            { href: adresse(server, 30), text: t.statistik.tage30, aktiv: tage === 30 },
            { href: adresse(server, 365), text: t.statistik.tage365, aktiv: tage === 365 },
          ]}
        />
      </div>
      <Suspense key={`${server}-${tage}`} fallback={<StatistikSkelett server={server} tage={tage} />}>
        <DuDaten s={s} tage={tage} server={server} />
      </Suspense>
    </div>
  );
}
