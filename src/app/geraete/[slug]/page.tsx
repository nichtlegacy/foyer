import { ChevronRight, ChevronsUpDown, Shield } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bildansicht } from "@/components/bildansicht";
import { GeraeteNav, NavIcon } from "@/components/geraete-nav";
import { Inhalt } from "@/components/inhalt";
import { Plate } from "@/components/plate";
import { inhalte, type AnleitungModul } from "@/content";
import { geraet } from "@/content/geraete";
import { GERAETE } from "@/lib/geraete";
import { seite } from "@/lib/seo";
import { sprache } from "@/server/sprache";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return GERAETE.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t, locale } = sprache();
  const g = geraet((await params).slug, locale);
  if (!g) return {};
  const lead = (await laden(g.slug))?.meta?.lead;
  return seite(g.titel, lead ? t.geraete.anleitungMeta(lead) : undefined);
}

/** Feste Import-Map je Sprache (src/content/<sprache>/index.ts); ohne Datei zeigt die Seite „entsteht gerade“ */
async function laden(slug: string): Promise<AnleitungModul | null> {
  const lade = inhalte(sprache().locale).anleitungen[slug];
  if (!lade) return null;
  try {
    return await lade();
  } catch {
    return null;
  }
}

export default async function Anleitung({ params }: Props) {
  const { slug } = await params;
  const { t, locale } = sprache();
  const g = geraet(slug, locale);
  if (!g) notFound();
  const mod = await laden(slug);
  const Body = mod?.default;
  return (
    <div className="wrap">
      <div className="doc">
        <GeraeteNav aktiv={slug} />
        <article>
          <Link className="docnav-m" href="/geraete">
            <span className="ni">
              <NavIcon g={g} />
            </span>
            {g.titel}
            <ChevronsUpDown aria-hidden />
          </Link>
          <header className="dochead">
            {g.plate ? (
              <Plate plate={g.plate} scale={g.plate.logos.length > 1 ? 0.95 : 1} />
            ) : (
              <span className="plate light" style={{ background: "var(--surface)", color: "var(--hi)" }}>
                <Shield aria-hidden style={{ width: 40, height: 40 }} />
              </span>
            )}
            <div>
              <nav className="crumbs" aria-label={t.gemein.pfad}>
                <Link href="/geraete">{t.geraete.titel}</Link>
                <ChevronRight aria-hidden />
                <span>{t.geraete.kategorien[g.kategorie]}</span>
              </nav>
              <h1>{g.titel}</h1>
              <p className="lead">{mod?.meta?.lead ?? g.kurz}</p>
            </div>
          </header>
          {Body ? <Body /> : <p className="lead" style={{ marginTop: 40 }}>{t.geraete.anleitungEntsteht}</p>}
        </article>
        <Inhalt />
      </div>
      <Bildansicht />
    </div>
  );
}
