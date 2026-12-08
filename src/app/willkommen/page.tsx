import type { Metadata } from "next";
import { Bildansicht } from "@/components/bildansicht";
import { anleitungSchritte } from "@/components/onboarding/anleitung";
import { Begruessung, Fertig, GuideTour, vorschlag, Willkommen } from "@/components/onboarding/ansichten";
import { Bibliotheken } from "@/components/onboarding/bibliotheken";
import { GeraetWizard } from "@/components/onboarding/geraet-wizard";
import { AnleitungFehlt, GeraeteAuswahl } from "@/components/onboarding/geraete-ansichten";
import { Rahmen } from "@/components/onboarding/rahmen";
import { Sammlungen } from "@/components/onboarding/sammlungen";
import { Wuensche } from "@/components/onboarding/wuensche";
import { geraet } from "@/content/geraete";
import { ablauf, ansichtImAblauf, ansichtVon, anleitungSlug, stufe, stufenAnzahl } from "@/lib/onboarding";
import * as daten from "@/server/daten";
import { merkeLogin, onboardingStand } from "@/server/nutzer";
import { getSession } from "@/server/session";
import { seite } from "@/lib/seo";
import { dienste } from "@/server/dienste";
import { instanz } from "@/server/instanz";
import { sprache } from "@/server/sprache";

export const generateMetadata = (): Metadata => seite(sprache().t.onboarding.titel, sprache().t.onboarding.beschreibung(instanz().name, dienste().seerr));

/** Name der Ansicht nach `ansicht`, für „Fertig mit …“ und „Als Nächstes“ */
const titelVon = (ansicht: string | undefined): string => (ansicht && geraet(anleitungSlug(ansicht) ?? "", sprache().locale)?.titel) || sprache().t.onboarding.naechsterSchritt;

/**
 * Onboarding (docs/onboarding.md). Der Stand liegt in der Datenbank (src/server/nutzer.ts). Eine Anleitung ist eine Ansicht:
 * die Schritte darin wechselt die Hülle im Browser, gespeichert wird im Hintergrund (`merkeSchritt`). Zwischen den Ansichten
 * speichern Zurück und Weiter über die Server Action `gehe` und laden neu.
 */
export default async function Seite() {
  const session = await getSession();
  if (!session) return <Begruessung />;
  const { t, locale } = sprache();

  const stand = onboardingStand(session.plexId) ?? merkeLogin(session);
  const q = await daten.deineGeraete(session);
  const bekannt = vorschlag(q.data);
  const gewaehlt = stand.geraete;

  // Schritte aller Anleitungen, die im Ablauf vorkommen (je Datei nur ein Import)
  const schritte = new Map(await Promise.all([...gewaehlt, "privatsphaere"].map(async (slug) => [slug, await anleitungSchritte(slug, locale)] as const)));
  // Seerr ist optional: ohne gibt es keinen Schritt „Wünsche“ und die Zählung („Schritt x von y“) kommt ohne ihn aus
  const { seerr, kuma } = dienste();
  const lauf = ablauf(gewaehlt, seerr);
  const anzahl = (ansicht: string) => Math.max(schritte.get(anleitungSlug(ansicht) ?? "")?.length ?? 0, 1);
  /** Schlüssel, mit dem man eine Ansicht betritt: Anleitungen beim ersten Schritt oder, von hinten kommend, beim letzten */
  const ziel = (ansicht: string | undefined, hinten = false) => (ansicht && anleitungSlug(ansicht) ? `${ansicht}:${hinten ? anzahl(ansicht) : 1}` : (ansicht ?? null));

  const { ansicht: gespeichert, teil } = ansichtVon(stand.schritt ?? "willkommen");
  // Ein gespeicherter Schritt, den es nicht mehr gibt (z. B. „wuensche“ nach dem Abschalten von Seerr), führt zum nächsten statt zum Anfang
  const key = ansichtImAblauf(gespeichert, lauf, !!stand.schritt);
  const i = lauf.indexOf(key);
  const zurueck = ziel(lauf[i - 1], true);
  const weiter = key === "geraete" ? "vor" : ziel(lauf[i + 1]);

  let inhalt: React.ReactNode;
  let weiterText = t.onboarding.weiter;
  let wahlAnfang: number | undefined;
  let teile: number | undefined;
  let abschlussText: string | undefined;
  let geraetSkip: string | undefined;
  let start = 1;
  const slug = anleitungSlug(key);

  if (key === "willkommen") {
    inhalt = <Willkommen name={session.name} seerr={seerr} />;
    weiterText = t.onboarding.einrichtungStarten;
  } else if (key === "geraete") {
    const vor = gewaehlt.length ? gewaehlt : bekannt;
    wahlAnfang = vor.length;
    inhalt = <GeraeteAuswahl vorgewaehlt={vor} />;
  } else if (slug) {
    const liste = schritte.get(slug) ?? [];
    if (!liste.length) {
      inhalt = <AnleitungFehlt slug={slug} />;
    } else {
      teile = liste.length;
      start = Math.min(Math.max(teil, 1), liste.length);
      weiterText = t.onboarding.erledigtWeiter;
      abschlussText = t.onboarding.fertigMit(titelVon(key));
      if (key.startsWith("geraet:")) geraetSkip = t.onboarding.geraetUeberspringenTitel(titelVon(key));
      const g = geraet(slug, locale);
      inhalt = <GeraetWizard slug={slug} geraet={{ titel: g?.titel ?? slug, kurz: g?.kurz ?? "" }} schritte={liste} />;
    }
  } else if (key === "bibliotheken") {
    inhalt = <Bibliotheken session={session} />;
  } else if (key === "sammlungen") {
    inhalt = <Sammlungen session={session} />;
  } else if (key === "wuensche") {
    inhalt = <Wuensche />;
  } else if (key === "guide") {
    inhalt = <GuideTour status={kuma} />;
  } else {
    inhalt = <Fertig name={session.name} thumb={session.thumb} geraete={gewaehlt.map((slug) => ({ slug, anleitung: !!schritte.get(slug)?.length }))} />;
    weiterText = t.onboarding.zumGuide;
  }

  return (
    <>
      <Rahmen
        aktuell={key}
        stufe={stufe(key, seerr)}
        stufen={stufenAnzahl(seerr)}
        index={i}
        anzahl={lauf.length}
        teile={teile}
        start={start}
        abschlussText={abschlussText}
        breit={key === "geraete" || !!slug}
        zurueck={zurueck}
        weiter={weiter}
        weiterText={weiterText}
        ueberspringen={geraetSkip}
        wahlAnfang={wahlAnfang}
      >
        {inhalt}
      </Rahmen>
      <Bildansicht />
    </>
  );
}
