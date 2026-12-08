import type { Texte } from "@/i18n";
import type { BibliothekInfo } from "@/lib/bibliotheken";
import { sichtbare } from "@/server/bibliotheken";
import { getSession } from "@/server/session";
import { sprache } from "@/server/sprache";

const qualitaet = (b: BibliothekInfo, t: Texte) => b.qualitaet ?? (b.bis ? t.bibliothekenHilfe.bis(b.bis) : null);

/** Karten der eigenen Bibliotheken. Ohne Sitzung: nichts. Es erscheinen nur Bibliotheken, die die Person hat und die die Website zeigt. */
export async function Bibliotheken() {
  const s = await getSession();
  if (!s) return null;
  const meine = (await sichtbare(s)).filter((b) => b.text);
  if (!meine.length) return null;
  const { t } = sprache();
  return (
    <div className="bibs">
      {meine.map((b) => {
        const q = qualitaet(b, t);
        return (
          <section className="bib" key={b.id}>
            <header>
              <h3>{b.name}</h3>
              <span className="tag">{b.standard ? t.bibliothekenHilfe.fuerAlle : t.bibliothekenHilfe.einzeln}</span>
            </header>
            <p>{b.text}</p>
            {q && (
              <dl>
                <dt>{t.bibliothekenHilfe.qualitaet}</dt>
                <dd>{q}</dd>
              </dl>
            )}
          </section>
        );
      })}
    </div>
  );
}
