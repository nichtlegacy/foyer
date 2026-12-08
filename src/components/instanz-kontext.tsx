"use client";

import { createContext, useContext } from "react";
import { STANDARDNAME } from "@/lib/marke";

/** Was Client-Komponenten von der Instanz brauchen: nur Öffentliches, aus dem Layout (src/app/layout.tsx). Nichts aus der Umgebung. */
export interface OeffentlicheInstanz {
  name: string;
  /** Plex Web (Basis für „In Plex ansehen“) */
  plexWeb?: string;
  /** Link für Nutzer zu Seerr; fehlt, wenn nicht eingerichtet */
  seerr?: string;
  /** Statusseite; fehlt ohne Kuma */
  status?: string;
}

const Kontext = createContext<OeffentlicheInstanz>({ name: STANDARDNAME });

export const InstanzProvider = Kontext.Provider;
export const useInstanz = () => useContext(Kontext);
