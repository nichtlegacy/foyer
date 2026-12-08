"use client";

import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import { Lesekarte } from "@/components/formular";
import { useSprache } from "@/components/sprache-kontext";
import css from "./einstellungen.module.css";

export interface AnbindungDaten {
  plexWeb: string;
  seerr: boolean;
  kuma: boolean;
}

/** Nur lesend: was in foyer.yaml und in der Umgebung steht */
export function KarteAnbindung({ anbindung, version }: { anbindung: AnbindungDaten; version: { foyer: string; schema: number } }) {
  const { t } = useSprache();
  const ta = t.admin.einstellungen.anbindung;
  const an = (b: boolean) => (b ? ta.an : ta.aus);
  return (
    <Lesekarte id="anbindung" titel={ta.titel} beschreibung={ta.hilfe}>
      <dl className={css.anbindung}>
        <div>
          <dt>{ta.plexWeb}</dt>
          <dd>{anbindung.plexWeb}</dd>
        </div>
        <div>
          <dt>{ta.seerr}</dt>
          <dd>{an(anbindung.seerr)}</dd>
        </div>
        <div>
          <dt>{ta.kuma}</dt>
          <dd>{an(anbindung.kuma)}</dd>
        </div>
        <div>
          <dt>{ta.version}</dt>
          <dd>
            {version.foyer} · {ta.schema} {version.schema}
          </dd>
        </div>
      </dl>
    </Lesekarte>
  );
}

/** Die wirksame Konfiguration als YAML, vom Server gerendert; Kopieren und Herunterladen laufen im Browser */
export function KarteSichern({ yaml }: { yaml: string }) {
  const { t } = useSprache();
  const ts = t.admin.einstellungen.sichern;
  const [kopiert, setKopiert] = useState(false);
  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(yaml);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 2000);
    } catch {
      // ohne Zwischenablage (http, Berechtigung) bleibt das Herunterladen
    }
  };
  const herunterladen = () => {
    const url = URL.createObjectURL(new Blob([yaml], { type: "text/yaml;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: ts.dateiname });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <Lesekarte id="sichern" titel={ts.titel} beschreibung={ts.hilfe}>
      <pre className={css.yaml} tabIndex={0} aria-label={ts.beschriftung}>
        {yaml}
      </pre>
      <div className={css.knoepfe}>
        <button type="button" className="btn soft" onClick={kopieren}>
          {kopiert ? <Check aria-hidden /> : <Copy aria-hidden />}
          {kopiert ? ts.kopiert : ts.kopieren}
        </button>
        <button type="button" className="btn soft" onClick={herunterladen}>
          <Download aria-hidden />
          {ts.herunterladen}
        </button>
        <span className="sr" role="status">
          {kopiert ? ts.kopiert : ""}
        </span>
      </div>
    </Lesekarte>
  );
}
