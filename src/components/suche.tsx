"use client";

import { CornerDownLeft, FileText, LifeBuoy, Search, Shield, SlidersHorizontal, Tv } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSprache } from "@/components/sprache-kontext";
import type { Texte } from "@/i18n";
import { BRANDS, type BrandId } from "@/lib/brands";
import { fundstelle, haeufig, markiere, suche, type Treffer } from "@/lib/suche";
import { Logo } from "./logo";

const LUCIDE = { tv: Tv, "life-buoy": LifeBuoy, "sliders-horizontal": SlidersHorizontal, "file-text": FileText, shield: Shield };

function Icon({ id }: { id?: string }) {
  if (id && id in BRANDS) {
    const b = id as BrandId;
    return <Logo id={b} h={Math.min(16, Math.floor(22 / BRANDS[b].aspect))} />;
  }
  const L = LUCIDE[(id as keyof typeof LUCIDE) ?? "file-text"] ?? FileText;
  return <L aria-hidden />;
}

/** Treffer in Titel oder Text hervorheben (`mark` ist in globals.css gestaltet) */
function Markiert({ text, q }: { text: string; q: string }) {
  return markiere(text, q).map(([t, m], i) => (m ? <mark key={i}>{t}</mark> : <Fragment key={i}>{t}</Fragment>));
}

/** Überschrift über den Vorschlägen im leeren Feld: erst die Probleme, dann die Geräte */
const gruppe = (t: Texte, h?: Treffer) => (h?.href.startsWith("/hilfe/") ? t.suche.haeufig : h?.href.startsWith("/geraete/") ? t.suche.geraetEinrichten : "");

/** Such-Modal: Strg K oder / öffnet, Pfeiltasten wählen, Enter öffnet. Knöpfe mit [data-search] öffnen es auch. */
export function Suche({ index }: { index: Treffer[] }) {
  const { t } = useSprache();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const opener = useRef<Element | null>(null);
  const suchend = q.trim() !== "";
  // Leeres Feld: feste Vorschläge. Ohne Treffer: dieselben Probleme plus der Weg zur Hilfe, damit die Liste nie leer bleibt.
  const vorschlaege = useMemo(() => haeufig(index), [index]);
  const treffer = useMemo(() => (suchend ? suche(q, index) : []), [q, index, suchend]);
  const hits = !suchend ? vorschlaege : treffer.length ? treffer : [...vorschlaege.filter((v) => v.href.startsWith("/hilfe/")), ...index.filter((i) => i.href === "/hilfe")];

  const show = useCallback(() => {
    opener.current = document.activeElement;
    setQ("");
    setSel(0);
    setOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show();
      } else if (e.key === "/" && document.activeElement === document.body) {
        e.preventDefault();
        show();
      } else if (e.key === "Escape") setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest?.("[data-search]")) show();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [show]);

  useEffect(() => {
    if (open) input.current?.focus();
    else {
      input.current?.blur();
      if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [open]);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const go = (t?: Treffer) => {
    if (!t) return;
    setOpen(false);
    router.push(t.href);
  };

  return (
    <div className={`search-dlg${open ? " open" : ""}`} role="dialog" aria-modal="true" aria-label={t.suche.titel} onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="sbox">
        <div className="sfield">
          <Search aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSel((s) => Math.min(s + 1, hits.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSel((s) => Math.max(s - 1, 0));
              } else if (e.key === "Enter" && !e.nativeEvent.isComposing) go(hits[sel]);
              else if (e.key === "Tab") e.preventDefault(); // Fokus bleibt im Dialog
            }}
            placeholder={t.suche.platzhalter}
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="go"
            spellCheck={false}
            role="combobox"
            aria-controls="sres"
            aria-expanded="true"
            aria-activedescendant={hits[sel] ? `sres-${sel}` : undefined}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="sres" id="sres" role="listbox" aria-label={suchend ? t.suche.treffer : t.suche.haeufig} ref={list}>
          {suchend && treffer.length === 0 && (
            <div className="sempty">
              <b>{t.suche.nichtsGefunden(q)}</b>
              {t.suche.nichtsHinweis}
            </div>
          )}
          {hits.map((h, i) => {
            const via = suchend ? fundstelle(q, h) : undefined;
            return (
              <Fragment key={h.href + h.t}>
                {!treffer.length && gruppe(t, h) && gruppe(t, h) !== gruppe(t, hits[i - 1]) && <p className="g">{gruppe(t, h)}</p>}
                <a
                  id={`sres-${i}`}
                  className="hit"
                  role="option"
                  href={h.href}
                  tabIndex={-1}
                  aria-selected={i === sel}
                  onClick={(e) => {
                    e.preventDefault();
                    go(h);
                  }}
                  onMouseMove={() => setSel(i)}
                >
                  <span className="ico">
                    <Icon id={h.icon} />
                  </span>
                  <span>
                    <b>{suchend && treffer.length ? <Markiert text={h.t} q={q} /> : h.t}</b>
                    <small>
                      {h.s}
                      {via ? <> · {t.suche.ueber(via)}</> : h.x ? <> · {suchend && treffer.length ? <Markiert text={h.x} q={q} /> : h.x}</> : null}
                    </small>
                  </span>
                  <CornerDownLeft className="go" aria-hidden />
                </a>
              </Fragment>
            );
          })}
        </div>
        <div className="sfoot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>{t.suche.auswaehlen}
          </span>
          <span>
            <kbd>Enter</kbd>{t.suche.oeffnen}
          </span>
        </div>
      </div>
    </div>
  );
}
