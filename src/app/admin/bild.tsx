"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Bild aus dem eigenen Proxy über einem Platzhalter (Initialen, Fläche): blendet erst ein, wenn es geladen ist,
 * und verschwindet bei einem Fehler. Der Platz gehört dem Platzhalter, deshalb springt nichts.
 */
export function Bild({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [stand, setStand] = useState<"laedt" | "ok" | "fehler">("laedt");
  // vor der Hydrierung schon geladen oder gescheitert: onLoad/onError kamen zu früh
  useEffect(() => {
    const i = ref.current;
    if (i?.complete) setStand(i.naturalWidth > 0 ? "ok" : "fehler");
  }, []);
  if (stand === "fehler") return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Bild kommt über den eigenen Bild-Proxy (nur für den Admin)
    <img ref={ref} className={className} data-ok={stand === "ok" ? "" : undefined} src={src} alt="" loading="lazy" decoding="async" onLoad={() => setStand("ok")} onError={() => setStand("fehler")} />
  );
}
