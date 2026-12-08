import { BRANDS, type BrandId } from "@/lib/brands";

/** Markenzeichen in fester Höhe, Breite aus dem Seitenverhältnis. Farbe über currentColor oder `color`. */
export function Logo({ id, h, color, className }: { id: BrandId; h: number; color?: string; className?: string }) {
  const b = BRANDS[id];
  return (
    <svg className={`logo${className ? ` ${className}` : ""}`} viewBox={b.box} height={h} width={Math.round(h * b.aspect)} aria-hidden="true" style={color ? { color } : undefined}>
      <path d={b.d} fill="currentColor" fillRule={"evenodd" in b ? "evenodd" : undefined} />
    </svg>
  );
}
