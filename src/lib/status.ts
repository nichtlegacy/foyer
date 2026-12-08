import type { Texte } from "@/i18n";
import type { Dienst } from "./typen";

/** Zeichen, die mitgeliefert werden (public/marken/dienste/<zeichen>.svg); alles andere zeigt ein neutrales Symbol */
export const BEKANNTE_ZEICHEN = ["plex", "seerr", "tautulli"] as const;
export const bekanntesZeichen = (z: string | undefined): z is (typeof BEKANNTE_ZEICHEN)[number] => !!z && (BEKANNTE_ZEICHEN as readonly string[]).includes(z);

/** Gesamtlage in einem Satz: Störung (mit Namen), alles läuft oder (bei Monitoren ohne Messung) unklar. Nie „läuft“ ohne Messung. */
export function gesamtLage(dienste: readonly Pick<Dienst, "name" | "aktuell">[], t: Texte): { art: "up" | "down" | "unklar"; satz: string } {
  const down = dienste.filter((d) => d.aktuell === "down");
  if (down.length) return { art: "down", satz: t.status.stoerungBei(down.map((d) => d.name).join(", ")) };
  if (dienste.every((d) => d.aktuell === "up")) return { art: "up", satz: t.status.alleLaufen };
  return { art: "unklar", satz: t.status.unklar };
}
