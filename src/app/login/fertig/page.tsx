import { sichererPfad } from "@/lib/onboarding";
import { SCHLUESSEL } from "@/server/ruecksprung";
import { Abschluss } from "./schliessen";
import { LoginRahmen } from "../rahmen";

/** Ziel von Plex nach der Bestätigung (Popup oder dasselbe Fenster); schließt die Anmeldung ab */
export default async function Seite({ searchParams }: { searchParams: Promise<{ next?: string | string[]; w?: string | string[] }> }) {
  const q = await searchParams;
  const next = sichererPfad(q.next) ?? undefined;
  const w = typeof q.w === "string" && SCHLUESSEL.test(q.w) ? q.w : undefined;
  return (
    <LoginRahmen>
      <Abschluss next={next} w={w} />
    </LoginRahmen>
  );
}
