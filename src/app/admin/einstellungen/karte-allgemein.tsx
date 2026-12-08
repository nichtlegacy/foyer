"use client";

import { useEffect, useMemo, useRef } from "react";
import { Abschnittskarte, Farbfeld, Textfeld } from "@/components/formular";
import { useSprache } from "@/components/sprache-kontext";
import { aufAkzent, normalisiereHex, PLEX_GELB, vorschauAkzent } from "@/lib/akzent";
import type { AbschnittStand } from "@/lib/einstellungen";
import { allgemeinEntsprichtYaml, allgemeinEntwurf, allgemeinUngueltig, allgemeinWerte, GRENZEN } from "@/lib/einstellungen-formular";
import { useAbschnitt } from "./use-abschnitt";

function setzeAkzent(hex: string | null | undefined) {
  const root = document.documentElement;
  if (hex) {
    root.style.setProperty("--accent", hex);
    root.style.setProperty("--on-accent", aufAkzent(hex));
    root.setAttribute("data-akzent", "");
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--on-accent");
    root.removeAttribute("data-akzent");
  }
}

/**
 * Vorschau der Akzentfarbe auf der ganzen Seite, solange die Einstellungen offen sind (die Seite selbst setzt die Eigenschaften am
 * `<html>`, siehe src/app/layout.tsx). Gezeigt wird immer die Farbe aus dem Entwurf: ungespeichert ist das die Vorschau, nach dem
 * Speichern und nach dem Verwerfen ist der Entwurf der Stand des Servers, ohne auf den neuen Props zu warten. Beim Verlassen der
 * Seite gilt wieder der bekannte Stand des Servers.
 */
function useAkzentVorschau(text: string, basis: string) {
  const ziel = vorschauAkzent(text, basis);
  const server = useRef(normalisiereHex(basis));
  useEffect(() => {
    server.current = normalisiereHex(basis);
  }, [basis]);
  useEffect(() => setzeAkzent(ziel), [ziel]);
  useEffect(() => () => setzeAkzent(server.current), []);
}

export function KarteAllgemein({ stand, gesperrt }: { stand: AbschnittStand<"allgemein">; gesperrt: boolean }) {
  const { t } = useSprache();
  const te = t.admin.einstellungen;
  const serverBasis = useMemo(() => allgemeinEntwurf(stand.wirksam), [stand.wirksam]);
  const yaml = useMemo(() => allgemeinEntwurf(stand.yaml), [stand.yaml]);
  const k = useAbschnitt({ abschnitt: "allgemein", stand, serverBasis, yaml, zuWerte: (e) => allgemeinWerte(e, yaml), gesperrt, entsprichtYaml: allgemeinEntsprichtYaml });
  useAkzentVorschau(k.entwurf.akzent, k.basis.akzent);
  return (
    <Abschnittskarte id="allgemein" titel={te.allgemein.titel} {...k.karte(allgemeinUngueltig(k.entwurf))}>
      <Textfeld
        label={te.allgemein.name.label}
        hilfe={te.allgemein.name.hilfe}
        wert={k.entwurf.name}
        onChange={(name) => k.setze((e) => ({ ...e, name }))}
        max={GRENZEN.name}
        zaehler={te.zaehler}
        placeholder={stand.yaml.name}
        gesperrt={gesperrt}
        fehler={k.fehler.has("name") ? te.feldUngueltig : undefined}
      />
      <Farbfeld wert={k.entwurf.akzent} onChange={(akzent) => k.setze((e) => ({ ...e, akzent }))} standard={PLEX_GELB} texte={te.allgemein.akzent} gesperrt={gesperrt} />
    </Abschnittskarte>
  );
}
