"use client";

import { useEffect } from "react";

/** Unsichtbar ohne Attribut: Animation mit `fill`, dann bleibt nur der Platzhalter der Kachel (Fläche, bei Wünschen Film/Serie). */
const versteckt = new WeakMap<HTMLImageElement, Animation>();
const weg = (i: HTMLImageElement) => versteckt.set(i, i.animate([{ opacity: 0 }], { duration: 0, fill: "forwards" }));

/**
 * Bilder, die nach ihrem Platzhalter nachladen (Poster aus dem Bild-Proxy), blenden ein statt aufzuploppen: beim `load` läuft eine kurze
 * Überblendung über die Web Animations API (kein Attribut, sonst meldet React bei nachgestreamten Teilen einen Hydrierungs-Unterschied).
 * Was vor der Hydrierung fertig war, steht schon da und bleibt unberührt. Ohne Bewegung bei reduzierter Bewegung. `load` bubbelt nicht,
 * darum Capture am Dokument. Karussell (eigene Überblendung), Lightbox, Kopf- und Fußzeile (Logos) sind ausgenommen.
 * Lädt ein Bild nicht (Quelle aus, 404), verschwindet es auf demselben Weg, statt das kaputte Bild-Symbol des Browsers zu zeigen;
 * auch Bilder, die schon vor der Hydrierung gescheitert sind.
 */
export function BildEin() {
  useEffect(() => {
    const ruhig = matchMedia("(prefers-reduced-motion: reduce)");
    const da = (e: Event) => {
      const i = e.target;
      // Neue Quelle nach einem Fehler: das Ausblenden aufheben
      if (i instanceof HTMLImageElement) versteckt.get(i)?.cancel();
      if (ruhig.matches || !(i instanceof HTMLImageElement) || i.closest(".slide, .lb, header, footer")) return;
      i.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "cubic-bezier(.22, 1, .36, 1)" /* --ease */ });
    };
    const kaputt = (e: Event) => {
      if (e.target instanceof HTMLImageElement) weg(e.target);
    };
    for (const i of document.images) if (i.complete && i.naturalWidth === 0) weg(i);
    document.addEventListener("load", da, true);
    document.addEventListener("error", kaputt, true);
    return () => {
      document.removeEventListener("load", da, true);
      document.removeEventListener("error", kaputt, true);
    };
  }, []);
  return null;
}
