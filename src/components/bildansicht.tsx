"use client";

import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSprache } from "@/components/sprache-kontext";

const EVENT = "foyer:bild";

/** Vorschaubild im Schritt; Klick öffnet die Bildansicht der Seite. */
export function Zoom({ src, alt, width, height }: { src: string; alt: string; width?: number; height?: number }) {
  const { t } = useSprache();
  return (
    <button
      className="zoom"
      aria-label={t.bildansicht.vergroessern(alt)}
      onClick={(e) => document.dispatchEvent(new CustomEvent(EVENT, { detail: e.currentTarget.querySelector("img") }))}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- statisches Bild aus public/ */}
      <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
      <span className="zi" aria-hidden="true">
        <Maximize2 />
      </span>
    </button>
  );
}

interface Shot {
  src: string;
  alt: string;
  step: number;
}

/**
 * Bildansicht für alle Bilder einer Seite: dunkler Hintergrund, Klick daneben, Esc oder Wischen nach unten schließt,
 * Pfeile und Wischen zur Seite blättern. Natives <dialog>, Scrollsperre über CSS (html:has(.lb[open])).
 */
export function Bildansicht() {
  const { t } = useSprache();
  const dlg = useRef<HTMLDialogElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [i, setI] = useState(0);
  const p0 = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const open = (e: Event) => {
      const el = (e as CustomEvent<HTMLImageElement>).detail;
      const all = [...document.querySelectorAll<HTMLImageElement>("article .shot img")];
      setShots(
        all.map((im) => {
          const li = im.closest(".step");
          return { src: im.currentSrc || im.src, alt: im.alt, step: li ? [...li.parentElement!.children].indexOf(li) + 1 : 0 };
        }),
      );
      setI(Math.max(0, all.indexOf(el)));
      dlg.current?.showModal();
    };
    document.addEventListener(EVENT, open);
    return () => document.removeEventListener(EVENT, open);
  }, []);

  const go = useCallback((d: number) => setI((v) => (shots.length ? (v + d + shots.length) % shots.length : 0)), [shots.length]);
  const s = shots[i];
  const reset = () => {
    if (img.current) {
      img.current.style.translate = "";
      img.current.style.opacity = "";
    }
  };

  return (
    <dialog
      className="lb"
      ref={dlg}
      aria-label={t.bildansicht.titel}
      onClick={(e) => {
        if (!(e.target as Element).closest("img, .lb-nav, .lb-x")) dlg.current?.close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(-1);
        if (e.key === "ArrowRight") go(1);
      }}
      onPointerDown={(e) => {
        if (e.isPrimary) p0.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!p0.current || e.pointerType === "mouse" || !img.current) return;
        const dy = e.clientY - p0.current.y;
        if (dy > 0) {
          img.current.style.translate = `0 ${dy}px`;
          img.current.style.opacity = String(1 - dy / 400);
        }
      }}
      onPointerUp={(e) => {
        const start = p0.current;
        p0.current = null;
        reset();
        if (!start || e.pointerType === "mouse") return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (dy > 100 && Math.abs(dy) > Math.abs(dx)) dlg.current?.close();
        else if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => {
        p0.current = null;
        reset();
      }}
    >
      <button className="lb-x" aria-label={t.bildansicht.schliessen} onClick={() => dlg.current?.close()}>
        <X />
      </button>
      {shots.length > 1 && (
        <button className="lb-nav prev" aria-label={t.bildansicht.vorheriges} onClick={() => go(-1)}>
          <ChevronLeft />
        </button>
      )}
      <figure>
        {/* eslint-disable-next-line @next/next/no-img-element -- Großansicht desselben Bildes */}
        {s && <img ref={img} id="lbImg" src={s.src} alt={s.alt} />}
        {s && (
          <figcaption>
            {s.step > 0 && <span>{t.bildansicht.schritt(s.step)}</span>}
            {s.alt}
            {shots.length > 1 && <span> {t.bildansicht.vonGesamt(i + 1, shots.length)}</span>}
          </figcaption>
        )}
      </figure>
      {shots.length > 1 && (
        <button className="lb-nav next" aria-label={t.bildansicht.naechstes} onClick={() => go(1)}>
          <ChevronRight />
        </button>
      )}
    </dialog>
  );
}
