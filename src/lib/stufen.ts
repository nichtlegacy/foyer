/**
 * Vier Stufen für ein Raster (Heatmap): Bereich vom 5. bis zum 95. Perzentil der Werte über null, nicht min bis max.
 * Sonst drückt eine einzelne lange Nacht alle üblichen Stunden in die unterste Stufe (wie die Kalender im
 * Quantified-Self-Dashboard). 0 heißt leer, 1 bis 4 die Stufen.
 */
export function bereich(werte: number[]): { lo: number; hi: number } | null {
  const s = werte.filter((v) => v > 0).sort((a, b) => a - b);
  if (!s.length) return null;
  const at = (q: number) => s[Math.round((s.length - 1) * q)];
  const lo = at(0.05);
  const hi = at(0.95);
  return hi > lo ? { lo, hi } : { lo: s[0], hi: s.at(-1)! };
}

export function stufe(v: number, b: { lo: number; hi: number } | null): 0 | 1 | 2 | 3 | 4 {
  if (v <= 0 || !b) return 0;
  const t = b.hi > b.lo ? Math.min(1, Math.max(0, (v - b.lo) / (b.hi - b.lo))) : 1;
  return t < 0.25 ? 1 : t < 0.5 ? 2 : t < 0.75 ? 3 : 4;
}
