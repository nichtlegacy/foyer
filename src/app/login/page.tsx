import { redirect } from "next/navigation";
import { sichererPfad } from "@/lib/onboarding";
import { PRODUCT, clientId } from "@/server/plex";
import { pruefeSitzung } from "@/server/session";
import { LoginKnopf } from "./login-knopf";
import { LoginRahmen } from "./rahmen";

/**
 * Anmeldung. Ist schon jemand angemeldet, geht es zum Ziel. Hat das Cookie ein gültiges Konto ohne Freigabe (nie gehabt oder
 * entzogen), zeigt die Seite das gleich, statt nur „ausgeloggt“; ebenso, wenn der Abgleich mit plex.tv gerade fehlt.
 */
export default async function Seite({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = sichererPfad((await searchParams).next) ?? undefined;
  const p = await pruefeSitzung();
  if (p.session) redirect(next ?? "/");
  const start = p.grund === "kein-zugang" ? "kein-zugang" : p.grund === "abgleich-fehlt" ? "nicht-erreichbar" : "bereit";
  return (
    <LoginRahmen>
      <LoginKnopf next={next} start={start} plex={{ clientId: clientId(), produkt: PRODUCT }} />
    </LoginRahmen>
  );
}
