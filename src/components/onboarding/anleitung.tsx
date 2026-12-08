import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { Bild, mdxComponents, Schritt } from "@/components/mdx";
import { inhalte } from "@/content";
import type { Locale } from "@/i18n";
import type { SchrittTeil } from "./geraet-wizard";

interface Modul {
  default: (props: { components?: Record<string, unknown> }) => ReactNode;
}

/** Platzhalter, an dem die geführte Ansicht den Rahmen der Schritte im MDX-Baum erkennt. */
const Rahmen = ({ children }: { children?: ReactNode }) => children;

/** Im Onboarding öffnen Links in einem neuen Tab, damit der Stand der Einrichtung vor Augen bleibt. */
const Link = ({ href, children }: { href?: string; children?: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener">
    {children}
  </a>
);

type SchrittEl = ReactElement<{ titel: string; id: string; wichtig?: boolean; children?: ReactNode }>;

function suche(node: ReactNode): ReactElement<{ children?: ReactNode }> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = suche(n);
      if (f) return f;
    }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return null;
  return node.type === Rahmen ? node : suche(node.props.children);
}

/** Ein Schritt, zerlegt: Text (Markdown, Einstellungen, Hinweise) und Bilder getrennt, damit die geführte Ansicht beides frei anordnen kann. */
function teil(el: SchrittEl): SchrittTeil {
  const alle = Children.toArray(el.props.children);
  const istBild = (c: ReactNode) => isValidElement(c) && c.type === Bild;
  const bilder = alle.filter(istBild);
  return {
    id: el.props.id,
    titel: el.props.titel,
    wichtig: !!el.props.wichtig,
    text: alle.filter((c) => !istBild(c)),
    bilder,
    quer: bilder.some((b) => isValidElement<{ quer?: boolean }>(b) && !!b.props.quer),
  };
}

/**
 * Die Schritte einer Anleitung aus src/content/<sprache>/anleitungen/<slug>.mdx, einzeln herausgelöst. Der MDX-Inhalt wird nicht
 * kopiert: die Datei wird mit ersetztem `<Schritte>` als Elementbaum erzeugt (ohne zu rendern) und die `<Schritt>`-Elemente
 * herausgesucht. `null` heißt: keine Datei. Eine Datei ohne Schritte liefert eine leere Liste.
 */
export async function anleitungSchritte(slug: string, locale: Locale): Promise<SchrittTeil[] | null> {
  // Feste Import-Map je Sprache (src/content/<sprache>/index.ts), nie ein Pfad aus der Eingabe
  const laden = inhalte(locale).anleitungen[slug];
  if (!laden) return null;
  let mod: Modul;
  try {
    mod = (await laden()) as unknown as Modul;
  } catch {
    return null;
  }
  const baum = mod.default({ components: { ...mdxComponents, Schritte: Rahmen, a: Link } });
  const rahmen = suche(baum);
  return Children.toArray(rahmen?.props.children)
    .filter((c): c is SchrittEl => isValidElement(c) && c.type === Schritt)
    .map(teil);
}
