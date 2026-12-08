import type { Metadata } from "next";
import { Suspense } from "react";
import { seite } from "@/lib/seo";
import { verlangeAdmin } from "@/server/admin-zugriff";
import { einstellungenDaten, einstellungenStand } from "@/server/einstellungen";
import { oeffentlicheUrlOk } from "@/server/config";
import { instanz } from "@/server/instanz";
import type { Session } from "@/server/session";
import { sprache } from "@/server/sprache";
import s from "../admin.module.css";
import { Reiter } from "../reiter";
import { Einstellungen } from "./einstellungen";
import { EinstellungenSkelett } from "./skelett";

export const generateMetadata = (): Metadata => seite(sprache().t.admin.einstellungen.titel, sprache().t.admin.einstellungen.beschreibung(instanz().name));

/** Der Origin aus FOYER_PUBLIC_URL, den die Schreibaktionen verlangen (src/server/einstellungen.ts → originErlaubt); ohne gültigen Wert null */
function oeffentlicherOrigin(): string | null {
  const basis = process.env.FOYER_PUBLIC_URL;
  return basis && oeffentlicheUrlOk(basis) ? new URL(basis).origin : null;
}

async function Inhalt({ session }: { session: Session }) {
  const daten = await einstellungenDaten(session);
  return <Einstellungen stand={einstellungenStand()} daten={daten} oeffentlich={oeffentlicherOrigin()} />;
}

/**
 * Einstellungen in der Weboberfläche: nur für den Owner (wie die Verwaltung, sonst 404). Kopf und Gerüst kommen sofort, die Bibliotheken
 * und Sammlungen aus Plex streamen nach. Gespeichert wird je Abschnitt über Server Actions (actions.ts).
 */
export default async function EinstellungenSeite() {
  const session = await verlangeAdmin();
  const { t } = sprache();
  return (
    <div className="wrap">
      <header className={`phead ${s.kopf}`}>
        <h1>{t.admin.einstellungen.titel}</h1>
        <p className="lead">{t.admin.einstellungen.lead}</p>
        <Reiter aktiv="einstellungen" />
      </header>
      <Suspense fallback={<EinstellungenSkelett />}>
        <Inhalt session={session} />
      </Suspense>
    </div>
  );
}
