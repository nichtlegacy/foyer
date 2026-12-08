import type { Kennzahlen } from "@/lib/typen";
import { sprache } from "@/server/sprache";

const prozent = (v: number) => `${Math.round(v * 100)} %`;

/** Eigener Wert unter der Serverzahl, mit dem Amber-Punkt der Wiedergaben-Karte */
function Du({ children }: { children: React.ReactNode }) {
  const { t } = sprache();
  return (
    <small className="kz-du">
      <i aria-hidden />
      {t.gemein.du} {children}
    </small>
  );
}

/** Vier Zahlen über dem Diagramm: läuft gerade, Stunden, Hauptzeit, Originalqualität (30 Tage, ohne Namen). */
export function KennzahlenLeiste({ k }: { k: Kennzahlen }) {
  const { t, f } = sprache();
  const zeit = (z: { tag: number; stunde: number }) => t.kennzahlen.zeit(t.kennzahlen.tagKurz[z.tag], z.stunde);
  const tag = (sek: number, month: "short" | "long" = "short") => f.datum(sek * 1000, { day: "numeric", month });
  const uhr = (sek: number) => f.datum(sek * 1000, { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="kz">
      <div className="card">
        <h3>{t.kennzahlen.laeuftGerade}</h3>
        <b>
          {k.jetzt !== null && <i className={`kz-live${k.jetzt ? "" : " aus"}`} aria-hidden />}
          {k.jetzt === null ? t.gemein.keinWert : k.jetzt === 0 ? t.kennzahlen.nichts : t.kennzahlen.stream(k.jetzt)}
        </b>
        {k.spitze && (
          <small title={t.kennzahlen.spitzeTitel(k.spitze.anzahl, tag(k.spitze.start, "long"), uhr(k.spitze.start))}>
            {t.kennzahlen.spitze(k.spitze.anzahl, tag(k.spitze.start))}
          </small>
        )}
      </div>
      <div className="card">
        <h3>{t.kennzahlen.geschaut}</h3>
        <b>{t.gemein.stunden(Math.round(k.alle.stunden))}</b>
        <Du>{t.gemein.stunden(Math.round(k.du.stunden))}</Du>
      </div>
      <div className="card">
        <h3>{t.kennzahlen.meistGeschaut}</h3>
        <b title={k.alle.zeit ? t.kennzahlen.meistTitel(t.kennzahlen.tagLang[k.alle.zeit.tag], k.alle.zeit.stunde) : undefined}>{k.alle.zeit ? zeit(k.alle.zeit) : t.gemein.keinWert}</b>
        <Du>{k.du.zeit ? zeit(k.du.zeit) : t.kennzahlen.nochZuWenig}</Du>
      </div>
      <div className="card">
        <h3>{t.kennzahlen.originalqualitaet}</h3>
        <b>{k.alle.original === null ? t.gemein.keinWert : prozent(k.alle.original)}</b>
        <Du>{k.du.original === null ? t.gemein.keinWert : prozent(k.du.original)}</Du>
      </div>
    </div>
  );
}
