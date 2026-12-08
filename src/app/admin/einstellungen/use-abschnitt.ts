"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { useSprache } from "@/components/sprache-kontext";
import type { KartenZustand } from "@/components/formular";
import type { Abschnitt, AbschnittStand, Ergebnis, Werte } from "@/lib/einstellungen";
import { geaendert, nachSpeichern, nachZuruecksetzen, pfadFehler, serverSchluessel, uebernimmStand, verwirfEntwurf, type Abgleich } from "@/lib/einstellungen-formular";
import { setzeZurueck, speichere } from "./actions";

type Grund = Extract<Ergebnis, { ok: false }>["grund"];

/**
 * Entwurf, Zustand und Speichern eines Abschnitts (jede Karte hat ihren eigenen). Die Felder bleiben kontrolliert und behalten ihren
 * Wert, auch nach dem Speichern; neue Props vom Server ersetzen den Entwurf nur, wenn er nichts Ungespeichertes enthält
 * (`uebernimmStand` in src/lib/einstellungen-formular.ts). Speichern läuft über `startTransition` und die Aktion.
 */
export function useAbschnitt<A extends Abschnitt, E>({ abschnitt, stand, serverBasis, yaml, zuWerte, gesperrt, entsprichtYaml }: { abschnitt: A; stand: AbschnittStand<A>; serverBasis: E; yaml: E; zuWerte: (e: E) => Werte[A]; gesperrt: boolean; entsprichtYaml?: (e: E, yaml: E) => boolean }) {
  const { t, f } = useSprache();
  const te = t.admin.einstellungen;
  const [a, setA] = useState<Abgleich<E>>(() => ({ basis: serverBasis, entwurf: serverBasis, rev: stand.rev, schluessel: serverSchluessel(stand.rev, serverBasis) }));
  const [meldung, setMeldung] = useState<{ grund: Grund; felder: Set<string> } | null>(null);
  const [gespeichert, setGespeichert] = useState(false);
  const [laeuft, start] = useTransition();
  const router = useRouter();

  // Neue Props: Abgleich noch in diesem Render (kein Zwischenbild mit altem Stand)
  const jetzt = uebernimmStand(a, stand.rev, serverBasis);
  if (jetzt !== a) setA(jetzt);
  const dirty = geaendert(jetzt);

  const setze = useCallback((neu: E | ((e: E) => E)) => {
    setA((v) => ({ ...v, entwurf: typeof neu === "function" ? (neu as (e: E) => E)(v.entwurf) : neu }));
    setMeldung(null);
    setGespeichert(false);
  }, []);

  const speichernNeu = () =>
    start(async () => {
      const gesendet = jetzt.entwurf;
      setMeldung(null);
      let r: Ergebnis;
      try {
        r = await speichere(abschnitt, jetzt.rev, zuWerte(gesendet));
      } catch {
        r = { ok: false, grund: "fehler" };
      }
      if (r.ok) {
        setA((v) => nachSpeichern(v, gesendet, r.rev));
        setGespeichert(true);
      } else setMeldung({ grund: r.grund, felder: pfadFehler(r.felder, abschnitt) });
    });

  const zuruecksetzen = () =>
    start(async () => {
      setMeldung(null);
      let r: Ergebnis;
      try {
        r = await setzeZurueck(abschnitt, jetzt.rev);
      } catch {
        r = { ok: false, grund: "fehler" };
      }
      if (r.ok) {
        setA((v) => nachZuruecksetzen(v, yaml, r.rev));
        setGespeichert(true);
      } else setMeldung({ grund: r.grund, felder: new Set() });
    });

  /**
   * Gilt für jeden Abschnitt; ohne eigene Prüfung zählen die gleichen gespeicherten Werte (Leerraum am Rand ist kein Unterschied). Sagt der Entwurf dasselbe wie foyer.yaml, würde Speichern eine Zeile anlegen, die foyer.yaml nur nachbildet und spätere Änderungen dort
   * still übersteuert. Ist etwas gespeichert: zurücksetzen. Ist nichts gespeichert: nur den Entwurf auf foyer.yaml setzen, nichts senden.
   */
  const speichern = () => {
    if (!(entsprichtYaml ? entsprichtYaml(jetzt.entwurf, yaml) : !geaendert({ basis: zuWerte(yaml), entwurf: zuWerte(jetzt.entwurf) }))) return speichernNeu();
    if (stand.quelle === "oberflaeche") return zuruecksetzen();
    setA((v) => ({ ...v, entwurf: v.basis }));
    setMeldung(null);
  };

  /**
   * Nach einem Konflikt: den Entwurf dieser Karte sofort verwerfen und auf den Stand der aktuellen Props setzen (die können schon der
   * neue Stand sein, dann ändert der Refresh nichts mehr), danach frisch laden. Andere Karten behalten ihre Entwürfe.
   */
  const uebernehmen = () => {
    setA(verwirfEntwurf(stand.rev, serverBasis));
    setMeldung(null);
    start(() => router.refresh());
  };

  const zustand: KartenZustand = laeuft ? "speichert" : meldung ? "fehler" : dirty ? "ungespeichert" : gespeichert ? "gespeichert" : "unveraendert";
  const herkunft = stand.ungueltig ? te.herkunft.ungueltig : stand.quelle === "oberflaeche" && stand.geaendert ? te.herkunft.oberflaeche(f.datum(stand.geaendert, { day: "2-digit", month: "2-digit", year: "numeric" })) : te.herkunft.yaml;

  /** Eigenschaften für `Abschnittskarte`; `ungueltig` sperrt das Speichern (Feld ungültig) */
  const karte = (ungueltig: boolean) => ({
    zustand,
    herkunft,
    ungueltig,
    gesperrt,
    kannZuruecksetzen: stand.quelle === "oberflaeche" || !!stand.ungueltig,
    ungueltigHinweis: stand.ungueltig ? te.ungueltigHinweis : undefined,
    fehler: meldung ? te.fehler[meldung.grund] : undefined,
    fehlerAktion: meldung?.grund === "konflikt" ? { label: te.stand.uebernehmen, onClick: uebernehmen } : undefined,
    onSpeichern: speichern,
    onZuruecksetzen: zuruecksetzen,
    texte: { ...te.karte },
  });

  return { entwurf: jetzt.entwurf, basis: jetzt.basis, dirty, setze, karte, fehler: meldung?.felder ?? new Set<string>() };
}
