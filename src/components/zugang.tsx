import { LogIn } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { DienstName } from "@/lib/dienste";
import { passt, type Bedingung } from "@/lib/zugang";
import { dienste } from "@/server/dienste";
import { zugang } from "@/server/bibliotheken";
import { getSession } from "@/server/session";
import { sprache } from "@/server/sprache";

/**
 * MDX-Bausteine für Inhalte, die nicht jeder sehen darf (docs/content.md → Visibility by library).
 * Server-Komponenten: Was hier nicht gerendert wird, steht weder im HTML noch im RSC-Strom.
 * Die Sitzung gilt je Anfrage einmal (getSession).
 */

/**
 * Kinder nur, wenn die Sitzung eine passende Bibliothek hat: `merkmal` (eines oder mehrere, eines genügt; Merkmale setzt foyer.yaml)
 * oder `standard` (mindestens eine Standard-Bibliothek). Ausgeblendete Bibliotheken zählen nie.
 */
export async function MitBibliothek({ children, ...bedingung }: Bedingung & { children: ReactNode }) {
  return passt(await zugang(await getSession()), bedingung) ? <>{children}</> : null;
}

/** Kinder nur, wenn der optionale Dienst (`seerr`, `kuma`) eingerichtet ist, z. B. ein Link auf eine Hilfeseite, die es sonst nicht gibt. */
export function MitDienst({ dienst, children }: { dienst: DienstName; children: ReactNode }) {
  return dienste()[dienst] ? <>{children}</> : null;
}

/** Kinder nur für Angemeldete. */
export async function Angemeldet({ children }: { children: ReactNode }) {
  return (await getSession()) ? <>{children}</> : null;
}

/** Hinweiskasten mit „Mit Plex anmelden“, nur für Ausgeloggte. `next` ist die Seite, auf die der Login zurückführt. */
export async function Ausgeloggt({ next, children }: { next: string; children: ReactNode }) {
  if (await getSession()) return null;
  return (
    <div className="gate">
      <div>{children}</div>
      <Link className="btn primary" href={`/login?next=${encodeURIComponent(next)}`}>
        <LogIn aria-hidden />
        {sprache().t.mdx.mitPlexAnmelden}
      </Link>
    </div>
  );
}
