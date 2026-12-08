import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Figtree } from "next/font/google";
import Link from "next/link";
import { Search } from "lucide-react";
import { BildEin } from "@/components/bild-ein";
import { Fusszeile } from "@/components/fusszeile";
import { InstanzProvider } from "@/components/instanz-kontext";
import { SpracheProvider } from "@/components/sprache-kontext";
import { Konto } from "@/components/konto";
import { NavLinks, TabBar } from "@/components/nav-links";
import { Suche } from "@/components/suche";
import { aufAkzent } from "@/lib/akzent";
import { hilfeIndex } from "@/lib/hilfe";
import { grundIndex } from "@/lib/suchindex";
import { zugang } from "@/server/bibliotheken";
import { plexWeb } from "@/lib/plex-links";
import { sichererPfad } from "@/lib/onboarding";
import { basis } from "@/lib/seo";
import { istAdmin } from "@/server/admin-zugriff";
import { instanz } from "@/server/instanz";
import { dienste } from "@/server/dienste";
import { seerrLink, statusLink } from "@/server/links";
import { getSession } from "@/server/session";
import { sprache } from "@/server/sprache";
import "./globals.css";
import { Markenzeichen } from "@/components/markenzeichen";
import { Wortmarke } from "@/components/wortmarke";

const figtree = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-figtree" });

export const generateMetadata = (): Metadata => basis();

/** Nur dunkel: Browserleiste in der Farbe von --bg (globals.css) */
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#121212" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  const kopf = await headers();
  const login = ["/login", "/login/fertig"].includes(kopf.get("x-foyer-pfad") ?? "");
  if (!session && !login) {
    const ziel = kopf.get("x-foyer-ziel");
    redirect(ziel?.startsWith("/login?next=") && sichererPfad(ziel) ? ziel : "/login?next=%2F");
  }
  const admin = await istAdmin(session);
  const { name, akzent } = instanz();
  const sp = sprache();
  const { locale, zeitzone, t } = sp;
  const oeffentlich = session ? { name, plexWeb: plexWeb(), seerr: seerrLink(), status: statusLink() } : { name };
  const eigene = await zugang(session);
  const verfuegbar = dienste();
  const index = session ? [...grundIndex(sp, eigene, verfuegbar), ...hilfeIndex(sp, eigene, verfuegbar)] : [];
  return (
    // Akzent: nur der geprüfte Hex-Wert (^#[0-9a-f]{6}$) und eine feste Textfarbe als Custom Properties im style-Attribut, kein freier CSS-Text
    <html lang={locale} className={figtree.variable} data-akzent={akzent ? "" : undefined} style={akzent ? ({ "--accent": akzent, "--on-accent": aufAkzent(akzent) } as React.CSSProperties) : undefined}>
      <body>
        <SpracheProvider locale={locale} zeitzone={zeitzone}>
        <InstanzProvider value={oeffentlich}>
        {session && <header className="top">
          <div className="wrap">
            <Link className="brand" href="/">
              <span className="mark">
                <Markenzeichen />
              </span>
              <Wortmarke name={name} />
            </Link>
            <NavLinks angemeldet={!!session} />
            <div className="top-end">
              <button className="searchbtn" data-search>
                <Search aria-hidden />
                {t.kopf.suchen}<kbd>{t.kopf.suchenTaste}</kbd>
              </button>
              <button className="iconbtn search-m" data-search aria-label={t.kopf.suchen}>
                <Search aria-hidden />
              </button>
              <Konto user={session && { name: session.name, thumb: session.thumb, admin }} />
            </div>
          </div>
        </header>}
        <main>{children}</main>
        {session && <>
          <Fusszeile angemeldet />
          <TabBar />
          <Suche index={index} />
          <BildEin />
        </>}
        </InstanzProvider>
        </SpracheProvider>
      </body>
    </html>
  );
}
