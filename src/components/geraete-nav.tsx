import { Shield, Tv } from "lucide-react";
import Link from "next/link";
import { BRANDS } from "@/lib/brands";
import { geraete } from "@/content/geraete";
import type { Geraet, Kategorie } from "@/lib/geraete";
import { sprache } from "@/server/sprache";
import { Logo } from "./logo";

export function NavIcon({ g }: { g: Geraet }) {
  if (g.nav === "tv") return <Tv aria-hidden />;
  if (g.nav === "shield") return <Shield aria-hidden />;
  return <Logo id={g.nav} h={Math.min(16, Math.floor(22 / BRANDS[g.nav].aspect))} />;
}

/** Linke Navigation der Anleitungen, nach Kategorie, einfarbige Zeichen. */
export function GeraeteNav({ aktiv }: { aktiv?: string }) {
  const { t, locale } = sprache();
  const cats = new Map<Kategorie, Geraet[]>();
  geraete(locale).forEach((g) => cats.set(g.kategorie, [...(cats.get(g.kategorie) ?? []), g]));
  return (
    <nav className="docnav" aria-label={t.geraete.anleitungen}>
      {[...cats].map(([c, gs]) => (
        <div key={c}>
          <p>{t.geraete.kategorien[c]}</p>
          {gs.map((g) => (
            <Link key={g.slug} href={`/geraete/${g.slug}`} aria-current={g.slug === aktiv ? "page" : undefined}>
              <span className="ni">
                <NavIcon g={g} />
              </span>
              {g.titel}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
