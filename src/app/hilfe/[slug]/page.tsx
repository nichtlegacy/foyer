import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bildansicht } from "@/components/bildansicht";
import { Inhalt } from "@/components/inhalt";
import { Abschnitt } from "@/components/mdx";
import { inhalte } from "@/content";
import { HILFE, hilfeSeiten, verwandte } from "@/content/hilfe";
import { seite } from "@/lib/seo";
import { dienste } from "@/server/dienste";
import { sprache } from "@/server/sprache";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return HILFE.map((h) => ({ slug: h.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const h = hilfeSeiten(sprache().locale, dienste()).find((x) => x.slug === slug);
  return h ? seite(h.titel, h.kurz) : {};
}

export default async function HilfeSeite({ params }: Props) {
  const { slug } = await params;
  // Seiten, die einen fehlenden Dienst (Seerr) voraussetzen, gibt es nicht: 404 wie bei jeder unbekannten Seite
  const verfuegbar = dienste();
  const { t, locale } = sprache();
  const h = hilfeSeiten(locale, verfuegbar).find((x) => x.slug === slug);
  if (!h) notFound();
  // Feste Import-Map je Sprache (src/content/<sprache>/index.ts)
  const { default: Body } = await inhalte(locale).hilfeSeiten[slug]();
  const weiter = verwandte(h, locale, verfuegbar);
  return (
    <div className="wrap">
      <div className="hdoc">
        <article className="hilfe-art">
          <nav className="crumbs" aria-label={t.gemein.pfad}>
            <Link href="/hilfe">{t.hilfe.titel}</Link>
            <ChevronRight aria-hidden />
            <span>{t.hilfe.bereiche[h.bereich]}</span>
          </nav>
          <h1>{h.titel}</h1>
          <p className="lead">{h.kurz}</p>
          <div className="prose">
            <Body components={{ h2: Abschnitt }} />
          </div>
          {weiter.length > 0 && (
            <nav className="weiter" aria-label={t.hilfe.verwandteSeiten}>
              <h2>{t.hilfe.weiterlesen}</h2>
              <div>
                {weiter.map((w) => (
                  <Link key={w.slug} href={`/hilfe/${w.slug}`}>
                    <b>{w.titel}</b>
                    <span>{w.kurz}</span>
                    <ChevronRight aria-hidden />
                  </Link>
                ))}
              </div>
            </nav>
          )}
        </article>
        <Inhalt min={3} />
      </div>
      <Bildansicht />
    </div>
  );
}
