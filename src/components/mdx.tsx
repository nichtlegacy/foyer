import { Check, Info } from "lucide-react";
import { Children, createElement, isValidElement, type ReactNode } from "react";
import { Bibliotheken } from "./bibliotheken-hilfe";
import { icon } from "@/lib/icons";
import { Zoom } from "./bildansicht";
import { bildmasse } from "./bildmasse";
import { plexWeb } from "@/lib/plex-links";
import { seerrLink } from "@/server/links";
import { sprache } from "@/server/sprache";
import { Angemeldet, Ausgeloggt, MitBibliothek, MitDienst } from "./zugang";

/**
 * Bausteine für Anleitungen und Hilfeseiten in MDX. Vertrag für Autoren: docs/content.md.
 * Nummern zählt CSS (.steps / .step::before), Inhaltsverzeichnis liest die h2 mit id.
 */

export function Schritte({ children }: { children: ReactNode }) {
  return <ol className="steps">{children}</ol>;
}

/** Ein Schritt. `wichtig` hebt die Nummer hervor (empfohlene Einstellungen). Ein <Bild> darin steht rechts, ein querformatiges darunter. */
export function Schritt({ titel, id, wichtig, children }: { titel: string; id: string; wichtig?: boolean; children: ReactNode }) {
  const all = Children.toArray(children);
  const bilder = all.filter((c) => isValidElement(c) && c.type === Bild);
  const text = all.filter((c) => !(isValidElement(c) && c.type === Bild));
  const quer = bilder.some((b) => isValidElement<BildProps>(b) && b.props.quer);
  return (
    <li className={`step${wichtig ? " key" : ""}`}>
      <div className={`step-in${!bilder.length || quer ? " wide" : ""}`}>
        <div>
          <h2 id={id}>{titel}</h2>
          {text}
          {quer && bilder}
        </div>
        {!quer && bilder}
      </div>
    </li>
  );
}

interface BildProps {
  src: string;
  alt: string;
  /** Herkunft, wenn das Bild nicht von uns ist, z. B. "mediaclients.wiki". */
  quelle?: string;
  /** Querformat (Fernseher, Browser): volle Breite unter dem Text. */
  quer?: boolean;
}

/** Bildschirmfoto zum Schritt. Klick öffnet die Bildansicht (Lightbox in der Seite). */
export function Bild({ src, alt, quelle, quer }: BildProps) {
  return (
    <figure className={`shot${quer ? " land" : ""}`}>
      <Zoom src={src} alt={alt} {...bildmasse(src)} />
      {quelle && <figcaption>{sprache().t.mdx.bildVon(quelle)}</figcaption>}
    </figure>
  );
}

/** Link auf Plex Web (`plexWebUrl` in foyer.yaml). */
export function PlexWeb({ children }: { children: ReactNode }) {
  return <a href={plexWeb()}>{children}</a>;
}

/** Link auf Seerr; nur auf Seiten mit `dienst: "seerr"` oder hinter `<MitDienst dienst="seerr">`, sonst bleibt der Text ohne Link. */
export function SeerrLink({ children }: { children: ReactNode }) {
  const href = seerrLink();
  return href ? <a href={href}>{children}</a> : <>{children}</>;
}

/** Englischer Menüname, wie er in der App steht. */
export function Ui({ children }: { children: ReactNode }) {
  return <span className="ui">{children}</span>;
}

export function Einstellungen({ children }: { children: ReactNode }) {
  return <div className="setbox">{children}</div>;
}

/** Eine empfohlene Einstellung: deutscher Name, englischer Menüname, Wert. */
export function Einstellung({ name, ui, wert }: { name: string; ui?: string; wert: string }) {
  return (
    <div className="setrow">
      <b>{name}</b>
      {ui && <span className="ui">{ui}</span>}
      <span className="val">
        <Check aria-hidden />
        {wert}
      </span>
    </div>
  );
}

/** Kurzer Hinweis im Fließtext, etwa eine Ausnahme für ältere Geräte. */
export function Hinweis({ children }: { children: ReactNode }) {
  return (
    <aside className="note">
      <Info aria-hidden />
      <div>{children}</div>
    </aside>
  );
}

/** „Kurz gesagt“ am Anfang einer Hilfeseite: die Antwort in ein, zwei Sätzen. */
export function Kurz({ children }: { children: ReactNode }) {
  return (
    <aside className="kurz">
      <b>{sprache().t.mdx.kurzGesagt}</b>
      {children}
    </aside>
  );
}

/** Raster aus Ursachen oder Möglichkeiten statt einer Liste. Je Karte ein Icon (Namen aus src/lib/icons.ts), eine Überschrift, ein bis zwei Sätze. */
export function Ursachen({ children }: { children: ReactNode }) {
  return <div className="ursachen">{children}</div>;
}

export function Ursache({ icon: name, titel, children }: { icon: string; titel: string; children: ReactNode }) {
  return (
    <div className="ursache">
      <span className="ursache-ico">
        {createElement(icon(name), { "aria-hidden": true })}
      </span>
      <div>
        <b>{titel}</b>
        {children}
      </div>
    </div>
  );
}

const text = (n: ReactNode): string => (typeof n === "string" ? n : Array.isArray(n) ? n.map(text).join("") : isValidElement<{ children?: ReactNode }>(n) ? text(n.props.children) : "");

/** Ankername aus einer Überschrift: klein, ohne Umlaute, mit Bindestrichen. */
export const anker = (s: string) =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** `##` in Hilfeseiten: bekommt einen Anker, damit das Inhaltsverzeichnis darauf springen kann. */
export function Abschnitt({ children }: { children?: ReactNode }) {
  return <h2 id={anker(text(children))}>{children}</h2>;
}

export const mdxComponents = { Schritte, Schritt, Bild, PlexWeb, SeerrLink, Ui, Einstellungen, Einstellung, Hinweis, Kurz, Ursachen, Ursache, MitBibliothek, MitDienst, Angemeldet, Ausgeloggt, Bibliotheken };
