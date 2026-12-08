import { ExternalLink, Info } from "lucide-react";
import Link from "next/link";
import { Wunsch } from "@/app/bibliothek/teile";
import s from "@/app/willkommen/willkommen.module.css";
import css from "./wuensche.module.css";

import { seerrLink } from "@/server/links";
import { sprache } from "@/server/sprache";

export function Wuensche() {
  const seerr = seerrLink();
  const w = sprache().t.onboarding.wuensche;
  return (
    <>
      <h1 className={s.h1} data-fokus>
        {w.h1}
      </h1>
      <p className={s.lead}>{w.lead}</p>

      <section className={css.seerr}>
        <figure className={css.bild}>
          <picture>
            <source media="(max-width: 560px)" srcSet="/onboarding/seerr-anfrage-handy.webp" width={600} height={112} />
            {/* Datenschutz: nur der Ausschnitt mit Titel und Knöpfen, ohne Konto und Admin-Bereiche */}
            <img src="/onboarding/seerr-anfrage.webp" alt={w.bildAlt} width={1600} height={439} decoding="async" />
          </picture>
          <figcaption>{w.bildUnterschrift}</figcaption>
        </figure>
        <div className={css.aktion}>
          {/* eslint-disable-next-line @next/next/no-img-element -- kleines SVG-Logo */}
          <img src="/marken/seerr.svg" alt="" width={48} height={48} />
          <div>
            <h2>Seerr</h2>
            <p>{w.anmelden}</p>
          </div>
          {seerr && (
            <a className={`btn primary ${css.knopf}`} href={seerr} target="_blank" rel="noopener">
              {w.oeffnen}
              <ExternalLink aria-hidden />
            </a>
          )}
        </div>
      </section>

      <h2 className={s.h2}>{w.soKommt}</h2>
      <Wunsch schmal />

      <aside className={`note ${css.hilfe}`}>
        <Info aria-hidden />
        <div>
          {w.taucht.vor}
          <Link href="/hilfe/wunsch-kommt-nicht-an" target="_blank" rel="noopener">
            {w.taucht.link}
          </Link>
        </div>
      </aside>
    </>
  );
}
