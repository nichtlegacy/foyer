"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ansichtVon, ersterNachWahl, geraeteListe, istAnleitung, schrittSchema } from "@/lib/onboarding";
import { onboardingFertig, onboardingNeu, onboardingUeberspringen, speichereSchritt } from "@/server/nutzer";
import { getSession } from "@/server/session";

/**
 * Schreibende Aktionen des Onboardings. Die Plex-ID kommt ausschließlich aus der Sitzung; aus dem Formular
 * werden nur ein Zielschritt und die Geräteliste gelesen und gegen feste Listen geprüft (docs/onboarding.md → Security).
 * Gegen fremde Herkunft schützt die Origin-Prüfung in src/proxy.ts.
 */
async function ichBin() {
  const s = await getSession();
  if (!s) redirect("/login?next=/willkommen");
  return s;
}

const Eingabe = z.object({
  /** Zielansicht; "vor" nur auf der Geräteauswahl, dort hängt das Ziel von der Auswahl ab */
  ziel: z.union([schrittSchema, z.literal("vor")]),
  wahl: z.boolean(),
  geraet: z.array(z.string()).transform(geraeteListe),
});

/** Zurück oder Weiter: speichert die Zielansicht (und auf der Geräteauswahl die Geräte) und lädt die Seite neu. */
export async function gehe(formData: FormData) {
  const s = await ichBin();
  const p = Eingabe.safeParse({ ziel: formData.get("ziel"), wahl: formData.has("wahl"), geraet: formData.getAll("geraet") });
  if (!p.success) return refresh();
  const { wahl, geraet } = p.data;
  let ziel = p.data.ziel;
  if (wahl) {
    // Mindestens ein Gerät, sonst nur nach vorn blockieren
    if (!geraet.length && ziel !== "willkommen") return refresh();
    if (ziel === "vor") ziel = ersterNachWahl(geraet)!;
  } else if (ziel === "vor") {
    return refresh();
  }
  speichereSchritt(s.plexId, ziel, wahl ? geraet : undefined);
  refresh();
}

/**
 * Speichert nur den Schritt in einer geführten Anleitung ("geraet:<slug>:<n>", "privatsphaere:<n>"), ohne die Seite neu zu laden.
 * Das Klicken durch die Schritte läuft im Browser, hier landet nur der Stand für später.
 */
export async function merkeSchritt(key: string) {
  const s = await ichBin();
  const p = schrittSchema.safeParse(key);
  if (!p.success) return;
  const { ansicht, teil } = ansichtVon(p.data);
  if (!istAnleitung(ansicht) || teil < 1) return;
  speichereSchritt(s.plexId, p.data);
}

export async function abschliessen() {
  onboardingFertig((await ichBin()).plexId);
  redirect("/");
}

export async function ueberspringen() {
  onboardingUeberspringen((await ichBin()).plexId);
  redirect("/");
}

/** Kontomenü „Einrichtung wiederholen“. */
export async function neuStarten() {
  onboardingNeu((await ichBin()).plexId);
  redirect("/willkommen");
}
