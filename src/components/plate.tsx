import type { Plate as P } from "@/lib/geraete";
import { Logo } from "./logo";

/** Fläche in Markenfarbe mit Zeichen darauf (Gerätekacheln, Kopf der Anleitung, Deine Geräte). */
export function Plate({ plate, scale = 1, className, children }: { plate: P; scale?: number; className?: string; children?: React.ReactNode }) {
  return (
    <span className={`plate${plate.light ? " light" : ""}${className ? ` ${className}` : ""}`} style={{ background: plate.bg }}>
      {plate.logos.map(([id, h, c], i) => (
        <Logo key={i} id={id} h={Math.round(h * scale)} color={c} />
      ))}
      {children}
    </span>
  );
}
