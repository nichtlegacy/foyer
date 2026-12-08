"use client";

import { createContext, useContext, useMemo } from "react";
import { erzeuge, type Locale, type Sprache } from "@/i18n";

/**
 * Sprache für Client-Komponenten. Aus dem Layout kommen nur Sprachcode und Zeitzone (zwei Strings); das Wörterbuch selbst
 * steckt im Bundle. Muster wie `useInstanz()`. Server-Komponenten nehmen `sprache()` aus src/server/sprache.ts.
 */
const Kontext = createContext<Sprache>(erzeuge());

export function SpracheProvider({ locale, zeitzone, children }: { locale: Locale; zeitzone: string; children: React.ReactNode }) {
  const wert = useMemo(() => erzeuge(locale, zeitzone), [locale, zeitzone]);
  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>;
}

export const useSprache = () => useContext(Kontext);
