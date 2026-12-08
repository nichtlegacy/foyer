import Link from "next/link";
import { kacheln } from "@/content/geraete";
import type { Geraet } from "@/lib/geraete";
import { sprache } from "@/server/sprache";
import { Plate } from "./plate";

/** Kacheln mit Markenfläche. `deine` markiert Geräte, mit denen die angemeldete Person schaut (kleines Avatar-Badge). */
export function GeraeteKacheln({ deine = [], avatar, liste }: { deine?: string[]; avatar?: string; liste?: Geraet[] }) {
  const { t, locale } = sprache();
  liste ??= kacheln(locale);
  return (
    <div className="guides">
      {liste.map((g) => (
        <Link key={g.slug} className="g" href={`/geraete/${g.slug}`}>
          <Plate plate={g.plate!}>
            {deine.includes(g.slug) && (
              <span className="badge" title={t.geraete.duSchaustDamit}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Avatar über den eigenen Proxy */}
                {avatar ? <img src={avatar} alt="" /> : null}
                {t.geraete.deinGeraet}
              </span>
            )}
          </Plate>
          <b>{g.titel}</b>
          <small>{g.kurz}</small>
        </Link>
      ))}
    </div>
  );
}
