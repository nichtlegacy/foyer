"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Gemeinsamer Tooltip für Balkenreihen (Status, Diagramm): nächster Balken zur Zeigerposition,
 * Tooltip über dem Balken, am Rand eingefangen. Maus: folgt und verschwindet beim Verlassen; Touch: bleibt bis Tipp daneben.
 */
export function useBarTip<W extends HTMLElement, T extends HTMLElement>(barSelector: string) {
  const wrap = useRef<W>(null);
  const tip = useRef<T>(null);
  const [k, setK] = useState<number | null>(null);
  // Mitte des Balkens und Breite des Bereichs; eingefangen wird erst nach dem Rendern, wenn die Breite des neuen Inhalts feststeht
  const [roh, setRoh] = useState({ x: 0, top: 0, breite: 0 });
  const [halb, setHalb] = useState(0);

  const show = (x: number) => {
    const w = wrap.current;
    const t = tip.current;
    if (!w || !t) return;
    const bars = [...w.querySelectorAll<HTMLElement>(barSelector)];
    let best = 1e9;
    let idx = 0;
    bars.forEach((b, i) => {
      const c = b.getBoundingClientRect();
      const d = Math.abs(c.left + c.width / 2 - x);
      if (d < best) {
        best = d;
        idx = i;
      }
    });
    const b = bars[idx];
    const host = (t.offsetParent as HTMLElement | null) ?? w;
    const r = host.getBoundingClientRect();
    const c = b.getBoundingClientRect();
    const fill = b.firstElementChild as HTMLElement | null;
    setK(idx);
    setRoh({ x: c.left + c.width / 2 - r.left, top: (fill ? fill.getBoundingClientRect().top : c.top) - r.top, breite: r.width });
  };

  useLayoutEffect(() => {
    if (k !== null && tip.current) setHalb(tip.current.offsetWidth / 2);
  }, [k]);
  const pos = { left: Math.min(Math.max(roh.x, halb), Math.max(halb, roh.breite - halb)), top: roh.top };

  useEffect(() => {
    const out = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setK(null);
    };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, []);

  const handlers = {
    onPointerMove: (e: React.PointerEvent) => show(e.clientX),
    onPointerDown: (e: React.PointerEvent) => show(e.clientX),
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") setK(null);
    },
  };
  return { wrap, tip, k, pos, handlers };
}
