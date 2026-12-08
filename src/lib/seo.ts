import "server-only";
import type { Metadata } from "next";
import { produktname } from "@/lib/marke";
import { config } from "@/server/config";
import { instanz } from "@/server/instanz";
import { sprache } from "@/server/sprache";

/**
 * Gemeinsame Metadaten: Vorschau für geteilte Links ja, Indexierung nein. Ausgeloggt (auch Link-Vorschauen von
 * Messengern) gibt es nur /login, also nur diese allgemeine Vorschau; Seitentitel sehen nur Angemeldete im Tab.
 * Seiten mit eigenem Titel benutzen `seite()`, weil Next `openGraph` je Seite komplett ersetzt statt zu mischen.
 */
export function site() {
  const { name } = instanz();
  return { name: produktname(name), beschreibung: sprache().t.seo.beschreibung(name) };
}

/** src/app/opengraph-image.png: Next hängt es nur an die Startseite, Unterseiten mit eigenem openGraph brauchen es ausdrücklich. Das Bild ist neutral (kein Servername). */
const bild = () => ({ url: "/opengraph-image.png", width: 1200, height: 630, alt: sprache().t.seo.bildAlt });
const og = (name: string) => ({ siteName: name, locale: sprache().t.meta.og, type: "website" as const, images: [bild()] });

export const ROBOTS: Metadata["robots"] = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: { index: false, follow: false, noimageindex: true },
};

export function seite(titel: string, beschreibung?: string): Metadata {
  const { name, beschreibung: standard } = site();
  const text = beschreibung ?? standard;
  const voll = `${titel} · ${name}`;
  return {
    title: titel,
    description: text,
    openGraph: { ...og(name), title: voll, description: text },
    twitter: { card: "summary_large_image", title: voll, description: text, images: [bild()] },
  };
}

/** Adresse aus FOYER_PUBLIC_URL; ohne gültige Konfiguration (Fixture-Modus, Build) fehlt sie, es gibt keinen Ersatz im Code. */
function basisUrl(): URL | undefined {
  try {
    return new URL(config().FOYER_PUBLIC_URL);
  } catch {
    return undefined;
  }
}

export function basis(): Metadata {
  const { name, beschreibung } = site();
  return {
    metadataBase: basisUrl(),
    applicationName: name,
    title: { default: name, template: `%s · ${name}` },
    description: beschreibung,
    openGraph: { ...og(name), title: name, description: beschreibung },
    twitter: { card: "summary_large_image", title: name, description: beschreibung, images: [bild()] },
    robots: ROBOTS,
    formatDetection: { telephone: false, email: false, address: false },
    appleWebApp: { title: name, statusBarStyle: "black-translucent" },
  };
}
