"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import s from "./sammlungen.module.css";

/** Reihe, die zuletzt seitlich gescrollt wurde, und wann (Zeitstempel des Wheel-Events) */
let geste: { el: Element; t: number } | null = null;
/** So lange nach dem letzten seitlichen Wheel-Event gehört eine Geste (mit Trackpad-Schwung) noch ihrer Reihe */
const GESTE_MS = 250;

/**
 * Wheel auf einer Reihe: Seitlich scrollt nur die Reihe, in der die Geste begann. Läuft der Schwung über eine andere
 * Reihe weiter, bleibt die stehen. Ein vorwiegend senkrechtes Scrollen (Trackpad leicht schräg) bewegt nur die Seite,
 * nicht nebenbei die Reihe unter dem Zeiger.
 */
function wheel(e: WheelEvent) {
  const el = e.currentTarget as Element;
  const faktor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
  if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
    if (!e.deltaX) return;
    e.preventDefault();
    scrollBy({ top: e.deltaY * faktor, behavior: "instant" });
    return;
  }
  if (geste && geste.el !== el && e.timeStamp - geste.t < GESTE_MS) {
    e.preventDefault();
    geste.t = e.timeStamp;
    return;
  }
  geste = { el, t: e.timeStamp };
}

/** Posterreihe mit Pfeilen am Rand: links erst, wenn schon geschoben wurde, rechts, solange noch etwas kommt. */
export function Reihe({ label, children }: { label: string; children: React.ReactNode }) {
  const { t } = useSprache();
  const ref = useRef<HTMLUListElement>(null);
  const [rand, setRand] = useState({ l: false, r: false });

  const pruefe = useCallback(() => {
    const el = ref.current;
    if (el) setRand({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Beim Neuladen stellt der Browser die seitliche Position der Reihe wieder her; die Seite bleibt, wo sie war,
    // die Reihen starten aber wieder links. Die Wiederherstellung kommt teils erst mit „load“, daher zweimal.
    const links = () => {
      el.scrollLeft = 0;
      pruefe();
    };
    links();
    if (document.readyState !== "complete") addEventListener("load", links, { once: true });
    const ro = new ResizeObserver(pruefe);
    ro.observe(el);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", wheel);
      removeEventListener("load", links);
    };
  }, [pruefe]);

  const schiebe = (d: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: d * el.clientWidth * 0.8, behavior: ruhig ? "auto" : "smooth" });
  };

  return (
    <div className={s.huelle}>
      <ul ref={ref} className={s.reihe} aria-label={label} onScroll={pruefe}>
        {children}
      </ul>
      <button type="button" className={s.pfeil} data-seite="l" hidden={!rand.l} aria-label={t.sammlungen.zurueck} onClick={() => schiebe(-1)}>
        <ChevronLeft aria-hidden />
      </button>
      <button type="button" className={s.pfeil} data-seite="r" hidden={!rand.r} aria-label={t.sammlungen.weiter} onClick={() => schiebe(1)}>
        <ChevronRight aria-hidden />
      </button>
    </div>
  );
}
