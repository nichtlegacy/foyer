"use client";

import { ArrowUpRight, ChartNoAxesColumn, LogIn, LogOut, MonitorSmartphone, MonitorX, RotateCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { neuStarten } from "@/app/willkommen/actions";
import { useInstanz } from "@/components/instanz-kontext";
import { useSprache } from "@/components/sprache-kontext";

/** Die Dienste, die man neben dem Guide nutzt, mit echtem Logo (public/marken/) */
const dienste = (plexWeb?: string, seerr?: string) => [
  ...(plexWeb ? [{ name: "Plex", href: plexWeb, logo: "/marken/plex.svg" }] : []),
  ...(seerr ? [{ name: "Seerr", href: seerr, logo: "/marken/seerr.svg" }] : []),
];

export interface KontoUser {
  name: string;
  thumb?: string;
  /** Nur der Owner: Eintrag „Admin-Seite“ */
  admin?: boolean;
}

/** Profilbild mit Menü, ausgeloggt der Login-Knopf. */
export function Konto({ user }: { user: KontoUser | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pfad = usePathname();
  const { plexWeb, seerr } = useInstanz();
  const { t } = useSprache();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!user) {
    return (
      <Link className="btn primary login" href={pfad && pfad !== "/" && !pfad.startsWith("/login") ? `/login?next=${encodeURIComponent(pfad)}` : "/login"}>
        <LogIn aria-hidden />
        <span className="lang">{t.konto.anmeldenLang}</span>
        <span className="knapp">{t.konto.anmeldenKurz}</span>
      </Link>
    );
  }

  const avatar = user.thumb ? (
    // eslint-disable-next-line @next/next/no-img-element -- Avatar kommt über den eigenen Bild-Proxy
    <img src={user.thumb} alt="" />
  ) : (
    <span className="initial">{user.name.slice(0, 1).toUpperCase()}</span>
  );

  return (
    <div className={`me${open ? " open" : ""}`} ref={ref}>
      <button className="avatar" aria-haspopup="true" aria-expanded={open} aria-label={t.konto.konto} onClick={() => setOpen((o) => !o)}>
        {avatar}
      </button>
      <div className="pop" role="menu">
        <div className="who">
          <span className="avatar">{avatar}</span>
          <div>
            <b>{user.name}</b>
            <small>{t.konto.angemeldetMit}</small>
          </div>
        </div>
        <hr />
        {dienste(plexWeb, seerr).map((d) => (
          <a key={d.name} className="dienst" href={d.href} role="menuitem" target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element -- kleines SVG-Markenzeichen */}
            <img src={d.logo} alt="" width={20} height={20} />
            {d.name}
            <ArrowUpRight aria-hidden />
          </a>
        ))}
        <hr />
        <Link href="/#geraete" role="menuitem" onClick={() => setOpen(false)}>
          <MonitorSmartphone aria-hidden />
          {t.konto.meineGeraete}
        </Link>
        <Link href="/statistik" role="menuitem" onClick={() => setOpen(false)}>
          <ChartNoAxesColumn aria-hidden />
          {t.konto.meineStatistik}
        </Link>
        {user.admin && (
          <Link href="/admin" role="menuitem" prefetch={false} onClick={() => setOpen(false)}>
            <ShieldCheck aria-hidden />
            {t.konto.admin}
          </Link>
        )}
        <form action={neuStarten}>
          <button type="submit" role="menuitem" className="menuitem">
            <RotateCcw aria-hidden />
            {t.konto.einrichtungWiederholen}
          </button>
        </form>
        <hr />
        <form action="/api/auth/logout" method="post">
          <button type="submit" role="menuitem" className="menuitem">
            <LogOut aria-hidden />
            {t.konto.abmelden}
          </button>
        </form>
        <form action="/api/auth/logout" method="post">
          <input type="hidden" name="ueberall" value="1" />
          <button type="submit" role="menuitem" className="menuitem">
            <MonitorX aria-hidden />
            {t.konto.ueberallAbmelden}
          </button>
        </form>
      </div>
    </div>
  );
}
