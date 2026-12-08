"use client";

import { ChartNoAxesColumn, House, LibraryBig, Layers, LifeBuoy, MonitorSmartphone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSprache } from "@/components/sprache-kontext";
import { isActive, navFuer, NAV } from "@/lib/nav";

const ICONS = { house: House, "monitor-smartphone": MonitorSmartphone, "library-big": LibraryBig, layers: Layers, chart: ChartNoAxesColumn, "life-buoy": LifeBuoy };

export function NavLinks({ angemeldet }: { angemeldet: boolean }) {
  const path = usePathname();
  const { t } = useSprache();
  return (
    <nav className="links" aria-label={t.nav.haupt}>
      {navFuer(angemeldet).map((n) => {
        const Icon = ICONS[n.icon];
        return (
          <Link key={n.href} href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined}>
            <Icon aria-hidden />
            {t.nav[n.id]}
          </Link>
        );
      })}
    </nav>
  );
}

/** Tab-Leiste am Handy (unter 820 px): die Punkte von oben ohne die persönlichen Zusätze (fünf Tabs sind das Maximum, das lesbar bleibt). */
export function TabBar() {
  const path = usePathname();
  const { t } = useSprache();
  return (
    <nav className="tabbar" aria-label={t.nav.haupt}>
      {NAV.filter((n) => !n.ohneTab).map((n) => {
        const Icon = ICONS[n.icon];
        return (
          <Link key={n.href} href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined}>
            <Icon aria-hidden />
            {t.nav[n.id]}
          </Link>
        );
      })}
    </nav>
  );
}
