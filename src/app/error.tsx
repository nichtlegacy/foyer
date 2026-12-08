"use client";

import { House, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useInstanz } from "@/components/instanz-kontext";
import { useSprache } from "@/components/sprache-kontext";

/** Laufzeitfehler einer Seite: Layout bleibt stehen, die Seite lässt sich neu laden. Keine Fehlerdetails im Browser. */
export default function Fehler({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Der Status steht nur mit Kuma auf der Startseite
  const { status } = useInstanz();
  const { t } = useSprache();
  return (
    <div className="wrap">
      <header className="phead">
        <h1>{t.fehler.titel}</h1>
        <p className="lead">{t.fehler.lead(!!status)}</p>
        <div className="phead-acts">
          <button className="btn primary" onClick={reset}>
            <RotateCcw aria-hidden />
            {t.fehler.nochEinmal}
          </button>
          <Link className="btn soft" href={status ? "/#status" : "/"}>
            <House aria-hidden />
            {status ? t.fehler.zumStatus : t.fehler.zurStartseite}
          </Link>
        </div>
      </header>
    </div>
  );
}
