import "server-only";
import { notFound } from "next/navigation";
import { fixtureMode } from "./config";
import { freigaben, freigabenStreng } from "./plex";
import { getSession, type Session } from "./session";

/**
 * Zugang zur Verwaltung (docs/onboarding.md → Security): doppelt geprüft.
 * Die Sitzung muss `admin` sein UND ihre Plex-ID muss der Owner-ID aus den Freigaben entsprechen.
 * Fehlt eines davon (oder die Owner-ID, weil plex.tv nicht antwortet), gibt es 404 ohne Hinweis, dass die Seite existiert.
 */
export function adminErlaubt(session: Pick<Session, "plexId" | "admin"> | null | undefined, ownerId: number | null | undefined): boolean {
  return !!session && session.admin === true && typeof ownerId === "number" && Number.isInteger(ownerId) && session.plexId === ownerId;
}

/** Fremdes Profilbild: nur für den Admin und nur für Personen mit Freigabe (kein Raten beliebiger IDs). Das eigene regelt der Bild-Proxy selbst. */
export function fremderAvatarErlaubt(session: Pick<Session, "plexId" | "admin"> | null | undefined, ownerId: number | null | undefined, id: string, freigegeben: Iterable<number>): boolean {
  if (!adminErlaubt(session, ownerId) || !/^[1-9]\d{0,14}$/.test(id)) return false;
  return new Set(freigegeben).has(Number(id));
}

/** Owner-ID aus den Freigaben (1 h im Zwischenspeicher), null wenn unbekannt. In der Testumgebung ist die Fixture-Person der Owner. */
export async function ownerId(): Promise<number | null> {
  if (fixtureMode()) return 1;
  try {
    return (await freigaben()).data?.adminId ?? null;
  } catch {
    return null;
  }
}

/**
 * Owner-ID für Schreibaktionen: nur aus einem frischen Stand der Freigaben (höchstens 1 h alt, sonst wird neu geholt). Ist plex.tv nicht
 * erreichbar und der Stand abgelaufen, gibt es keine ID (null) und die Aktion wird abgelehnt. In der Testumgebung ist die Fixture-Person der Owner.
 */
export async function ownerIdFrisch(): Promise<number | null> {
  if (fixtureMode()) return 1;
  try {
    const q = await freigabenStreng();
    return q.ok ? q.data.adminId : null;
  } catch {
    return null;
  }
}

/** Ob die Sitzung die Verwaltung sehen darf (für den Menüeintrag). */
export async function istAdmin(session: Session | null): Promise<boolean> {
  return !!session?.admin && adminErlaubt(session, await ownerId());
}

/** Für die Seite: liefert die Sitzung des Admins, alles andere endet in `notFound()` (404). */
export async function verlangeAdmin(): Promise<Session> {
  const session = await getSession();
  if (!session || !adminErlaubt(session, await ownerId())) notFound();
  return session;
}

/** Plex-IDs mit Freigabe, für die der Admin ein Profilbild sehen darf */
export async function freigegebeneIds(): Promise<number[]> {
  try {
    return Object.keys((await freigaben()).data?.nutzer ?? {}).map(Number);
  } catch {
    return [];
  }
}
