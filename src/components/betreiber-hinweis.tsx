import { instanz, type HinweisOrt } from "@/server/instanz";
import { getSession } from "@/server/session";
import { Hinweis } from "./mdx";

/**
 * Text des Betreibers (`hinweise.<ort>` in foyer.yaml) im Baustein `.note`. Nur Text (React maskiert), Absätze an Leerzeilen.
 * Ohne Anmeldung nie sichtbar, unabhängig davon, wo die Seite ihn einbindet.
 */
export async function BetreiberHinweis({ ort }: { ort: HinweisOrt }) {
  const text = instanz().hinweise[ort];
  if (!text || !(await getSession())) return null;
  return (
    <Hinweis>
      {text.split(/\n\s*\n/).map((absatz, i) => (
        <p key={i}>{absatz.trim()}</p>
      ))}
    </Hinweis>
  );
}
