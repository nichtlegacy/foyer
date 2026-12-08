"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, LogIn } from "lucide-react";
import { useSprache } from "@/components/sprache-kontext";
import { knopfText, Meldung, merker, merkerDa, pruefen, Warten, type Status } from "../login-knopf";

/**
 * Ziel von Plex nach der Bestätigung (forwardUrl). Diese Seite schließt die Anmeldung selbst ab, damit sie auch ohne
 * das ursprüngliche Fenster klappt (Handy, In-App-Browser, blockiertes Popup):
 * - Anmeldung im selben Fenster (Merker in sessionStorage): Sitzung holen, dann direkt zum Ziel.
 * - Anderer Browser als beim Start: Kontonamen anzeigen und erst nach Bestätigung zum Ziel.
 * - Popup: Sitzung holen und das Fenster schließen; die Ursprungsseite merkt es beim nächsten Abfragen. Lässt sich das Fenster
 *   nicht schließen (z. B. weil plex.tv die Verbindung zum Öffner trennt), steht hier „Angemeldet“ mit einem Knopf.
 */
export function Abschluss({ next, w }: { next?: string; w?: string }) {
  const { t } = useSprache();
  const [zustand, setZustand] = useState<Status | "angemeldet">("wartet");
  const [konto, setKonto] = useState<{ name: string; w: string } | null>(null);
  const [ziel, setZiel] = useState(next ?? "/");

  useEffect(() => {
    let aus = false;
    const hier = merkerDa();
    const bis = Date.now() + 60_000;
    // Der Schlüssel muss nicht in Verlauf und Lesezeichen bleiben
    if (w) history.replaceState(null, "", next ? `?next=${encodeURIComponent(next)}` : location.pathname);
    async function los() {
      const r = await pruefen(next, w);
      if (aus) return;
      if (r.status === "bestaetigen") {
        if (w) setKonto({ name: r.name, w });
        return;
      }
      if (r.status === "ok") {
        merker(null);
        if (hier || r.hier) return window.location.replace(r.ziel ?? "/");
        setZiel(r.ziel ?? "/");
        setZustand("angemeldet");
        window.close();
        return;
      }
      // Plex leitet erst nach der Bestätigung hierher; „wartet“ heißt nur, dass plex.tv den Token noch nicht herausgibt
      if (r.status !== "wartet" || Date.now() > bis) return setZustand(r.status === "wartet" ? "abgelaufen" : r.status);
      setTimeout(los, 1500);
    }
    los();
    return () => {
      aus = true;
    };
  }, [next, w]);

  const nochmal = `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  async function bestaetigen(schluessel: string) {
    setKonto(null);
    const r = await pruefen(next, undefined, new URLSearchParams({ w: schluessel, bestaetigen: "1" }));
    if (r.status === "ok") {
      merker(null);
      window.location.replace(r.ziel ?? "/");
    } else {
      setZustand(r.status === "wartet" || r.status === "bestaetigen" ? "nicht-erreichbar" : r.status);
    }
  }

  if (konto && konto.w === w)
    return (
      <div className="login-meldung" aria-live="polite">
        <span className="login-ic">
          <LogIn aria-hidden />
        </span>
        <div>
          <h2>{t.login.bestaetigenTitel(konto.name)}</h2>
          <form className="login-acts" method="post" onSubmit={(event) => {
            event.preventDefault();
            void bestaetigen(w);
          }}>
            <button type="submit" className="btn primary">{t.login.bestaetigen}</button>
            <Link className="btn text" href={nochmal} replace>{t.login.abbrechen}</Link>
          </form>
        </div>
      </div>
    );
  if (zustand === "wartet" || zustand === "ok") return <Warten titel={t.login.abschluss} />;
  if (zustand === "angemeldet")
    return (
      <div className="login-meldung" aria-live="polite">
        <span className="login-ic ok">
          <Check aria-hidden />
        </span>
        <div>
          <h2>{t.login.angemeldet}</h2>
          <p>{t.login.angemeldetText}</p>
          <div className="login-acts">
            <Link className="btn soft" href={ziel} replace>
              {t.login.hierWeiter}
            </Link>
          </div>
        </div>
      </div>
    );
  return (
    <Meldung fehler={zustand}>
      <Link className="btn primary" href={nochmal} replace>
        <LogIn aria-hidden />
        {knopfText(zustand, t)}
      </Link>
    </Meldung>
  );
}
