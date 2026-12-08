"use client";

import { useEffect, useRef, useState } from "react";
import { useSprache } from "@/components/sprache-kontext";

/**
 * „Auf dieser Seite“: liest die Überschriften (h2[id] im Artikel: Schritte und Abschnitte), scrollt weich hin
 * (bei reduzierter Bewegung direkt) und markiert beim Lesen den aktuellen Abschnitt. `min`: ab so vielen Überschriften erscheint es.
 */
export function Inhalt({ min = 1 }: { min?: number }) {
  const { t } = useSprache();
  const [items, setItems] = useState<{ id: string; t: string }[]>([]);
  const [cur, setCur] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    const heads = [...document.querySelectorAll<HTMLHeadingElement>("article h2[id]")];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Die Überschriften stehen erst nach dem Rendern im DOM
    setItems(heads.map((h) => ({ id: h.id, t: h.textContent ?? "" })));
    heads.forEach((h) => (h.tabIndex = -1));
    const spy = () => {
      if (lock.current || !heads.length) return;
      let k = 0;
      heads.forEach((h, i) => {
        if (h.getBoundingClientRect().top < innerHeight * 0.3) k = i;
      });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) k = heads.length - 1;
      setCur(k);
    };
    spy();
    addEventListener("scroll", spy, { passive: true });
    return () => removeEventListener("scroll", spy);
  }, []);

  if (items.length < min) return <aside className="toc" />;

  return (
    <aside className="toc">
      <p>{t.mdx.aufDieserSeite}</p>
      {items.map((it, i) => (
        <a
          key={it.id}
          href={`#${it.id}`}
          aria-current={i === cur ? "true" : undefined}
          onClick={(e) => {
            e.preventDefault();
            const h = document.getElementById(it.id);
            if (!h) return;
            setCur(i);
            const y = h.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(h).scrollMarginTop);
            lock.current = true;
            const done = () => (lock.current = false);
            addEventListener("scrollend", done, { once: true });
            setTimeout(done, 1500);
            scrollTo({ top: y, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
            h.focus({ preventScroll: true });
            history.replaceState(null, "", `#${it.id}`);
          }}
        >
          {it.t}
        </a>
      ))}
    </aside>
  );
}
