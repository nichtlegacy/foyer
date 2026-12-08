import { ChevronRight, Film, Music, Swords, Tv } from "lucide-react";
import Link from "next/link";
import { sprache } from "@/server/sprache";
import type { BibliothekTyp, Merkmal } from "@/lib/bibliotheken";
import type { Bibliothek } from "@/lib/typen";

/** Zeichen je Art der Bibliothek: Anime (Merkmal) vor Film, Serie und Musik */
export const ICON = { anime: Swords, movie: Film, show: Tv, artist: Music };
export const iconArt = (b: { typ: BibliothekTyp; merkmale: readonly Merkmal[] }): keyof typeof ICON => (b.merkmale.includes("anime") ? "anime" : b.typ);

function Spalte({ titel, neu, libs }: { titel: string; neu: string; libs: Bibliothek[] }) {
  const { t, f } = sprache();
  const n = f.zahl;
  const sorted = [...libs].sort((a, b) => b.anzahl - a.anzahl);
  const top = Math.max(...sorted.map((l) => l.anzahl), 1);
  return (
    <div className="lcol">
      <p className="lch">
        <span>{titel}</span>
        <span>
          {neu}
          <small>{t.bibliothekenKarte.sieben}</small>
        </span>
      </p>
      {sorted.map((l) => {
        const Icon = ICON[iconArt(l)];
        const sub = l.typ === "show" && l.folgen ? t.gemein.folgen(l.folgen) : l.typ === "artist" && l.folgen ? t.gemein.titel(l.folgen) : null;
        // Tautulli zählt bei manchen Bibliotheken mehr neue Folgen als vorhanden: dann nichts anzeigen
        const wk = l.neu7 > 0 && (l.typ !== "show" || !l.folgen || l.neu7 < l.folgen) ? `+${n(l.neu7)}` : null;
        return (
          <div className="lrow" key={l.id}>
            <span className="ic">
              <Icon aria-hidden />
            </span>
            <span className="nm">
              {l.name}
              {sub && <small>{sub}</small>}
            </span>
            <span className="ct">
              {n(l.anzahl)}
              {l.typ === "artist" && <small>{t.bibliothekenKarte.kuenstler}</small>}
            </span>
            <span className={`nw${wk ? "" : " none"}`}>{wk ?? "–"}</span>
            <span className="bar" aria-hidden>
              <i style={{ width: `${+Math.max(1, (l.anzahl / top) * 100).toFixed(2)}%` }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Deine Bibliotheken: nach Art getrennt, Neu als eigene Spalte, Spur unter Name und Zahl: Länge = Größe in der Spalte. */
export function BibliothekenKarte({ libs }: { libs: Bibliothek[] }) {
  const { t } = sprache();
  return (
    <div className="card">
      <div className="libhead">
        <h3>{t.bibliothekenKarte.titel}</h3>
        <span>{t.bibliothekenKarte.freigegeben(libs.length)}</span>
        <Link className="more" href="/bibliothek">
          {t.bibliothekenKarte.wasWoLandet}
          <ChevronRight aria-hidden />
        </Link>
      </div>
      <div className="lcols">
        <Spalte titel={t.bibliothekenKarte.filme} neu={t.bibliothekenKarte.neueFilme} libs={libs.filter((l) => l.typ === "movie")} />
        <Spalte titel={t.bibliothekenKarte.serien} neu={t.bibliothekenKarte.neueFolgen} libs={libs.filter((l) => l.typ !== "movie")} />
      </div>
    </div>
  );
}
