"use client";

import { Info } from "lucide-react";
import { useMemo } from "react";
import { Abschnittskarte, Auswahlliste } from "@/components/formular";
import { useSprache } from "@/components/sprache-kontext";
import type { AbschnittStand } from "@/lib/einstellungen";
import { sammlungenEntsprichtYaml, sammlungenEntwurf, sammlungenWerte, unbekannteTitel } from "@/lib/einstellungen-formular";
import type { Auswahl } from "@/lib/formular";
import css from "./einstellungen.module.css";
import { useAbschnitt } from "./use-abschnitt";

export interface SammlungDaten {
  titel: string;
  bibliotheken: string[];
  anzahl: number;
}

export function KarteSammlungen({ stand, gesperrt, sammlungen, bibliotheken, unvollstaendig }: { stand: AbschnittStand<"sammlungen">; gesperrt: boolean; sammlungen: readonly SammlungDaten[]; bibliotheken: readonly string[]; unvollstaendig: boolean }) {
  const { t, f } = useSprache();
  const te = t.admin.einstellungen;
  const ts = te.sammlungen;
  const titel = useMemo(() => sammlungen.map((s) => s.titel), [sammlungen]);
  const serverBasis = useMemo(() => sammlungenEntwurf(stand.wirksam, titel), [stand.wirksam, titel]);
  const yaml = useMemo(() => sammlungenEntwurf(stand.yaml, titel), [stand.yaml, titel]);
  const k = useAbschnitt({ abschnitt: "sammlungen", stand, serverBasis, yaml, zuWerte: (a: Auswahl) => sammlungenWerte(a), gesperrt, entsprichtYaml: sammlungenEntsprichtYaml });
  const zeilen = useMemo(() => sammlungen.map((s) => ({ id: s.titel, label: s.titel, gruppen: s.bibliotheken, meta: `${s.bibliotheken.join(", ")} · ${te.bibliotheken.titelAnzahl(f.zahl(s.anzahl))}` })), [sammlungen, te, f]);
  const gruppen = useMemo(() => bibliotheken.filter((b) => sammlungen.some((s) => s.bibliotheken.includes(b))), [bibliotheken, sammlungen]);
  const unbekannt = unbekannteTitel(k.entwurf, titel);
  return (
    <Abschnittskarte id="sammlungen" titel={ts.titel} beschreibung={ts.hilfe} {...k.karte(false)}>
      <p className={`note ${css.ohneRand}`}>
        <Info aria-hidden />
        <span>
          {ts.gleicherTitel} {te.keineSperre}
        </span>
      </p>
      {unvollstaendig && (
        <p className={`note ${css.ohneRand}`} role="status">
          <Info aria-hidden />
          <span>{ts.unvollstaendig}</span>
        </p>
      )}
      {/* Ohne Antwort von Plex und ohne Titel wäre die leere Liste irreführend („passt nicht zur Suche“): der Hinweis oben genügt */}
      {(zeilen.length > 0 || !unvollstaendig) && <Auswahlliste
        zeilen={zeilen}
        wert={k.entwurf}
        onChange={(a) => k.setze({ ausblenden: [...a.ausblenden], oben: [...a.oben] })}
        max={{ ausblenden: ts.maxAusblenden, oben: ts.maxOben }}
        gruppen={gruppen}
        texte={ts.auswahl}
        gesperrt={gesperrt}
      />}
      {unbekannt > 0 && <p className={css.klein}>{ts.unbekannt(unbekannt)}</p>}
    </Abschnittskarte>
  );
}
