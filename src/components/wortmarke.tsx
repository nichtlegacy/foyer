import { STANDARDNAME } from "@/lib/marke";

/** Wortmarke im Kopf, in der Fußzeile und im Onboarding: „<Name> <Foyer>“, beim Standardnamen nur „Foyer“ (Stil `.brand span`, globals.css). */
export function Wortmarke({ name }: { name: string }) {
  return name === STANDARDNAME ? <>{STANDARDNAME}</> : <>{name} <span>{STANDARDNAME}</span></>;
}
