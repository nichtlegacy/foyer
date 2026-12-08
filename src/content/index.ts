import type { ComponentType } from "react";
import type { MDXComponents } from "mdx/types";
import type { Locale } from "@/i18n/locales";
import type { GeraetText } from "@/lib/geraete";
import type { HilfeText } from "./hilfe";
import { de } from "./de";

/** Eine Anleitung als Modul: der Text und `meta` (docs/content.md) */
export interface AnleitungModul {
  default: ComponentType<{ components?: MDXComponents }>;
  meta?: { lead?: string };
}
export interface HilfeModul {
  default: ComponentType<{ components?: MDXComponents }>;
}

/** Was eine Sprache an Inhalten mitbringt. Struktur (Slugs, Reihenfolge, Dienste, Merkmale) bleibt in src/lib/geraete.ts und src/content/hilfe.ts. */
export interface Inhalte {
  geraete: Record<string, GeraetText>;
  hilfe: Record<string, HilfeText>;
  /** Je Slug aus GERAETE (eine fehlende Datei zeigt die Seite als „entsteht gerade“) */
  anleitungen: Record<string, () => Promise<AnleitungModul>>;
  /** Je Slug aus HILFE */
  hilfeSeiten: Record<string, () => Promise<HilfeModul>>;
}

/** Ein Eintrag je Sprache (docs/translations.md) */
const INHALTE: Record<Locale, Inhalte> = { de };

export const inhalte = (locale: Locale): Inhalte => INHALTE[locale];
