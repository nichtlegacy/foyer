"use client";

import { Info } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSprache } from "@/components/sprache-kontext";
import type { Abschnitt, AbschnittStand } from "@/lib/einstellungen";
import { adresseFalsch, type PlexBibliothek } from "@/lib/einstellungen-formular";
import css from "./einstellungen.module.css";
import { KarteAllgemein } from "./karte-allgemein";
import { KarteBibliotheken } from "./karte-bibliotheken";
import { KarteSammlungen, type SammlungDaten } from "./karte-sammlungen";
import { KarteHinweise, KarteLive, KarteZuletzt } from "./karten-startseite";
import { KarteAnbindung, KarteSichern, type AnbindungDaten } from "./karten-lesen";

export type Staende = { [A in Abschnitt]: AbschnittStand<A> } & { schreibbar: boolean };

export interface FormularDaten {
  bibliotheken: PlexBibliothek[];
  plexOk: boolean;
  sammlungen: SammlungDaten[];
  anbindung: AnbindungDaten;
  version: { foyer: string; schema: number };
  yaml: string;
  fehler: string[];
}

/** Die Seite der Einstellungen: Karten je Abschnitt (eigener Entwurf, eigenes Speichern), links die Sprungmarken */
const keineAdresse = () => () => {};
const aktuelleAdresse = () => window.location.origin;
const serverAdresse = () => null;

/** Reihenfolge der Karten und ihrer Sprungmarken */
const KARTEN = ["allgemein", "zuletzt", "live", "hinweise", "bibliotheken", "sammlungen", "anbindung", "sichern"] as const;

/**
 * Der Abschnitt, in dem man gerade liest: der letzte, dessen Oberkante die Kopfzeile erreicht hat; am Seitenende der letzte (kurze Karten
 * kämen sonst nie nach oben). Nur nötig, solange die Sprungmarken sichtbar sind (ab 1101 px).
 */
function useAktiverAbschnitt() {
  const [aktiv, setAktiv] = useState<string>(KARTEN[0]);
  useEffect(() => {
    const breit = window.matchMedia("(min-width: 1101px)");
    let rahmen = 0;
    const messe = () => {
      rahmen = 0;
      if (!breit.matches) return;
      const amEnde = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let ziel: string = KARTEN[0];
      if (amEnde) ziel = KARTEN[KARTEN.length - 1];
      else for (const id of KARTEN) if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 120) ziel = id;
      setAktiv(ziel);
    };
    const an = () => {
      rahmen ||= requestAnimationFrame(messe);
    };
    messe();
    window.addEventListener("scroll", an, { passive: true });
    window.addEventListener("resize", an);
    return () => {
      cancelAnimationFrame(rahmen);
      window.removeEventListener("scroll", an);
      window.removeEventListener("resize", an);
    };
  }, []);
  return aktiv;
}

export function Einstellungen({ stand, daten, oeffentlich }: { stand: Staende; daten: FormularDaten; oeffentlich: string | null }) {
  const { t } = useSprache();
  const te = t.admin.einstellungen;
  // Über eine andere Adresse als FOYER_PUBLIC_URL scheitert jedes Speichern: vorher sagen und die Karten sperren
  const adresse = useSyncExternalStore(keineAdresse, aktuelleAdresse, serverAdresse);
  const falsch = adresseFalsch(oeffentlich, adresse);
  const gesperrt = !stand.schreibbar || falsch;
  const aktiv = useAktiverAbschnitt();
  const marken = KARTEN.map((id) => [id, te[id].titel] as const);
  return (
    <div className={css.layout}>
      <nav className={css.marken} aria-label={te.sprungmarken}>
        <ul>
          {marken.map(([id, name]) => (
            <li key={id}>
              <a href={`#${id}`} aria-current={aktiv === id ? "true" : undefined}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className={css.karten}>
        {falsch && oeffentlich && (
          <p className={`note ${css.ohneRand}`} role="status">
            <Info aria-hidden />
            <span>
              {te.falscheAdresse(oeffentlich)} <a href={`${oeffentlich}/admin/einstellungen`}>{te.zurAdresse}</a>
            </span>
          </p>
        )}
        {!stand.schreibbar && (
          <p className={`note ${css.ohneRand}`} role="status">
            <Info aria-hidden />
            <span>{te.nurLesen}</span>
          </p>
        )}
        {daten.fehler.length > 0 && (
          <div className={css.ausfall} role="status">
            <b>{te.quellenFehlerTitel}</b>
            {te.quellenFehlerText}
            <ul>
              {daten.fehler.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        )}
        <KarteAllgemein stand={stand.allgemein} gesperrt={gesperrt} />
        <KarteZuletzt stand={stand.zuletzt} gesperrt={gesperrt} />
        <KarteLive stand={stand.live} gesperrt={gesperrt} />
        <KarteHinweise stand={stand.hinweise} gesperrt={gesperrt} seerr={daten.anbindung.seerr} />
        <KarteBibliotheken stand={stand.bibliotheken} gesperrt={gesperrt} plex={daten.bibliotheken} plexOk={daten.plexOk} />
        <KarteSammlungen stand={stand.sammlungen} gesperrt={gesperrt} sammlungen={daten.sammlungen} bibliotheken={daten.bibliotheken.map((b) => b.name)} unvollstaendig={daten.fehler.length > 0} />
        <KarteAnbindung anbindung={daten.anbindung} version={daten.version} />
        <KarteSichern yaml={daten.yaml} />
      </div>
    </div>
  );
}
