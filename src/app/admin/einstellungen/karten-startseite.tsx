"use client";

import { useMemo } from "react";
import { Info } from "lucide-react";
import { Abschnittskarte, Schalter, Segmente, Textbereich } from "@/components/formular";
import { useSprache } from "@/components/sprache-kontext";
import type { AbschnittStand } from "@/lib/einstellungen";
import { GRENZEN, HINWEIS_ORTE, hinweiseEntwurf, hinweiseUngueltig, hinweiseWerte, liveWerte } from "@/lib/einstellungen-formular";
import { useAbschnitt } from "./use-abschnitt";

/** „Zuletzt hinzugefügt“ auf der Startseite: je Bibliothek oder gemischt */
export function KarteZuletzt({ stand, gesperrt }: { stand: AbschnittStand<"zuletzt">; gesperrt: boolean }) {
  const { t } = useSprache();
  const te = t.admin.einstellungen;
  const m = te.zuletzt.modus;
  const k = useAbschnitt({ abschnitt: "zuletzt", stand, serverBasis: stand.wirksam, yaml: stand.yaml, zuWerte: (e) => e, gesperrt });
  return (
    <Abschnittskarte id="zuletzt" titel={te.zuletzt.titel} {...k.karte(false)}>
      <Segmente
        legende={m.legende}
        hilfe={k.entwurf.modus === "gemischt" ? m.hilfeGemischt : m.hilfeBibliotheken}
        optionen={[
          { wert: "bibliotheken", label: m.bibliotheken },
          { wert: "gemischt", label: m.gemischt },
        ]}
        wert={k.entwurf.modus}
        onChange={(modus) => k.setze({ modus })}
        gesperrt={gesperrt}
      />
    </Abschnittskarte>
  );
}

/** „Gerade läuft“ auf der Startseite: ganz abschalten oder alle Streams zeigen */
export function KarteLive({ stand, gesperrt }: { stand: AbschnittStand<"live">; gesperrt: boolean }) {
  const { t } = useSprache();
  const te = t.admin.einstellungen;
  const tl = te.live;
  const k = useAbschnitt({ abschnitt: "live", stand, serverBasis: stand.wirksam, yaml: stand.yaml, zuWerte: liveWerte, gesperrt });
  const e = k.entwurf;
  return (
    <Abschnittskarte id="live" titel={tl.titel} beschreibung={tl.hilfe} {...k.karte(false)}>
      <Schalter label={tl.anzeigen.label} hilfe={tl.anzeigen.hilfe} an={e.anzeigen} onChange={(anzeigen) => k.setze((v) => ({ ...v, anzeigen }))} gesperrt={gesperrt} />
      <Schalter
        label={tl.alleStreams.label}
        hilfe={e.anzeigen ? tl.alleStreams.hilfe : `${tl.alleStreams.hilfe} ${tl.alleStreams.ohneAnzeige}`}
        an={e.alleStreams}
        onChange={(alleStreams) => k.setze((v) => ({ ...v, alleStreams }))}
        gesperrt={gesperrt || !e.anzeigen}
      />
      {e.anzeigen && e.alleStreams && (
        <p className="note" role="status">
          <Info aria-hidden />
          <span>{tl.alleStreams.hinweis}</span>
        </p>
      )}
    </Abschnittskarte>
  );
}

/** Kurze Texte des Betreibers an vier festen Orten */
export function KarteHinweise({ stand, gesperrt, seerr }: { stand: AbschnittStand<"hinweise">; gesperrt: boolean; seerr: boolean }) {
  const { t } = useSprache();
  const te = t.admin.einstellungen;
  const serverBasis = useMemo(() => hinweiseEntwurf(stand.wirksam), [stand.wirksam]);
  const yaml = useMemo(() => hinweiseEntwurf(stand.yaml), [stand.yaml]);
  const k = useAbschnitt({ abschnitt: "hinweise", stand, serverBasis, yaml, zuWerte: hinweiseWerte, gesperrt });
  return (
    <Abschnittskarte id="hinweise" titel={te.hinweise.titel} beschreibung={te.hinweise.hilfe} {...k.karte(hinweiseUngueltig(k.entwurf))}>
      {HINWEIS_ORTE.map((o) => (
        <Textbereich
          key={o}
          label={te.hinweise.orte[o]}
          hilfe={o === "wuensche" && !seerr ? `${te.hinweise.orteHilfe[o]} ${te.hinweise.ohneSeerr}` : te.hinweise.orteHilfe[o]}
          wert={k.entwurf[o]}
          onChange={(text) => k.setze((e) => ({ ...e, [o]: text }))}
          max={GRENZEN.hinweis}
          zaehler={te.zaehler}
          zeilen={3}
          gesperrt={gesperrt}
          fehler={k.fehler.has(o) ? te.feldUngueltig : undefined}
        />
      ))}
    </Abschnittskarte>
  );
}
