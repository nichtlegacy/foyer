import { CircleHelp, House, MonitorSmartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { seite } from "@/lib/seo";
import { sprache } from "@/server/sprache";

export const generateMetadata = (): Metadata => seite(sprache().t.nichtGefunden.metaTitel);

export default function NichtGefunden() {
  const { t } = sprache();
  return (
    <div className="wrap">
      <header className="phead">
        <h1>{t.nichtGefunden.titel}</h1>
        <p className="lead">{t.nichtGefunden.lead}</p>
        <div className="phead-acts">
          <Link className="btn primary" href="/">
            <House aria-hidden />
            {t.fehler.zurStartseite}
          </Link>
          <Link className="btn soft" href="/geraete">
            <MonitorSmartphone aria-hidden />
            {t.start.geraetWaehlen}
          </Link>
          <Link className="btn soft" href="/hilfe">
            <CircleHelp aria-hidden />
            {t.hilfe.titel}
          </Link>
        </div>
      </header>
    </div>
  );
}
