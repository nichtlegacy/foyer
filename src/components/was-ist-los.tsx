"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { icon } from "@/lib/icons";
import { useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import type { HilfeSeite } from "@/content/hilfe";


/** Erster Satz fett, Rest normal. */
function Schritt({ t }: { t: string }) {
  const m = t.match(/^(.+?[.?:])\s+(.*)$/);
  return (
    <li>
      <span>
        {m ? (
          <>
            <b>{m[1]}</b> {m[2]}
          </>
        ) : (
          <b>{t}</b>
        )}
      </span>
    </li>
  );
}

/**
 * „Was ist los?“: Auswahl der häufigsten Probleme, rechts Ursache, Schritte und Link zur ganzen Seite.
 * Alle Antworten liegen im selben Grid-Feld übereinander (die höchste bestimmt die Höhe), nur die gewählte ist sichtbar:
 * so springt die Seite beim Umschalten nicht.
 */
export function WasIstLos({ seiten }: { seiten: Pick<HilfeSeite, "slug" | "titel" | "symptom">[] }) {
  const { t } = useSprache();
  const list = seiten.filter((s) => s.symptom);
  const [i, setI] = useState(0);
  if (!list.length) return null;
  return (
    <section className="triage">
      <div
        className="sym"
        role="tablist"
        aria-label={t.hilfe.wasIstLos}
        onKeyDown={(e) => {
          const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          const j = (i + d + list.length) % list.length;
          setI(j);
          (e.currentTarget.children[j] as HTMLElement).focus();
        }}
      >
        {list.map((x, j) => {
          const I = icon(x.symptom!.icon);
          return (
            <button key={x.slug} role="tab" id={`sy-${x.slug}`} aria-controls={`ans-${x.slug}`} aria-selected={j === i} tabIndex={j === i ? 0 : -1} onClick={() => setI(j)}>
              <I aria-hidden />
              {x.symptom!.name}
            </button>
          );
        })}
      </div>
      <div className="ans-stack">
        {list.map((x, j) => (
          <div className="ans" role="tabpanel" id={`ans-${x.slug}`} aria-labelledby={`sy-${x.slug}`} data-on={j === i ? "" : undefined} inert={j !== i} key={x.slug}>
            <h2>{x.titel}</h2>
            <p className="why">{x.symptom!.ursache}</p>
            <ol>
              {x.symptom!.schritte.map((t) => (
                <Schritt key={t} t={t} />
              ))}
            </ol>
            <div className="go">
              <Link className="btn" href={`/hilfe/${x.slug}`}>
                {t.hilfe.mehrDazu}
                <ArrowRight aria-hidden />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
