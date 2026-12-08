import { Shield } from "lucide-react";
import s from "@/app/willkommen/willkommen.module.css";
import { Plate } from "@/components/plate";
import type { Texte } from "@/i18n";
import { GERAETE } from "@/lib/geraete";

/** Kürzere Titel für Kacheln, in denen der Titel eine Zeile haben muss (Auswahl, Fertig): aus dem Wörterbuch, sonst der Titel des Geräts. */
export const wahlTitel = (slug: string, titel: string, t: Texte): string => t.onboarding.auswahl.kurzTitel[slug] ?? titel;

/** Zeichen eines Geräts oder der Privatsphäre-Anleitung als kleine Fläche; bei mehreren Zeichen wird sie breiter statt zu beschneiden. Nur die Struktur, keine Texte (auch im Browser nutzbar). */
export function Zeichen({ slug, className }: { slug: string; className?: string }) {
  const g = GERAETE.find((x) => x.slug === slug);
  const mehr = (g?.plate?.logos.length ?? 0) > 1;
  const klasse = `${s.mini}${mehr ? ` ${s.mehr}` : ""}${className ? ` ${className}` : ""}`;
  return g?.plate ? (
    <Plate className={klasse} plate={g.plate} scale={mehr ? 0.6 : 0.7} />
  ) : (
    <span className={`plate light ${klasse}`} style={{ background: "var(--surface)", color: "var(--hi)" }}>
      <Shield aria-hidden />
    </span>
  );
}
