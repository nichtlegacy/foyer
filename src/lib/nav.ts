/** Hauptnavigation (docs/pages.md) */
export interface NavEintrag {
  href: string;
  /** Schlüssel des Namens im Wörterbuch (nav.<id>) */
  id: "start" | "geraete" | "bibliothek" | "sammlungen" | "statistik" | "hilfe";
  /** Symbol in der Kopfzeile und in der Tab-Leiste */
  icon: "house" | "monitor-smartphone" | "library-big" | "layers" | "chart" | "life-buoy";
  /** Nur angemeldet sichtbar */
  nurAngemeldet?: boolean;
  /** Nicht in der Tab-Leiste am Handy: sie hat Platz für fünf Punkte, der Zugang geht dort über das Kontomenü */
  ohneTab?: boolean;
}

export const NAV: NavEintrag[] = [
  { href: "/", id: "start", icon: "house" },
  { href: "/geraete", id: "geraete", icon: "monitor-smartphone" },
  { href: "/bibliothek", id: "bibliothek", icon: "library-big" },
  { href: "/sammlungen", id: "sammlungen", icon: "layers" },
  { href: "/statistik", id: "statistik", icon: "chart", nurAngemeldet: true, ohneTab: true },
  { href: "/hilfe", id: "hilfe", icon: "life-buoy" },
];

export const navFuer = (angemeldet: boolean) => NAV.filter((n) => angemeldet || !n.nurAngemeldet);

export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
