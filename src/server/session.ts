import "server-only";
import { cache as proAnfrage } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { KEIN_FILTER, type InhaltsFilter } from "@/lib/inhaltsfilter";
import { fixtureMode, klartextHttp } from "./config";
import { bibliothekenVon, freigaben } from "./plex";
import fixtures from "./fixtures/daten.json";
import { abgemeldetAb } from "./nutzer";
import { freigabenFrisch, SESSION_COOKIE, SESSION_TTL_S, verifySession } from "./sitzung";

/**
 * Sitzung aus dem signierten Cookie (docs/architecture.md → Sign-in and session). Das Cookie trägt Plex-ID, Name,
 * Bibliotheks-IDs und Ausstellungszeit; die Freigaben gleicht der Server stündlich mit `shared_servers` ab.
 * FOYER_DATA=fixtures liefert einen Testnutzer.
 */
export interface Session {
  plexId: number;
  name: string;
  /** Avatar über den eigenen Bild-Proxy, nie eine Plex-URL */
  thumb?: string;
  /** Freigegebene Plex-Bibliotheks-IDs */
  libs: number[];
  /** Inhaltsfilter der Freigabe (Plex verbirgt ihr Titel mit bestimmten Labels); wie die Bibliotheken je Anfrage aus plex.tv, nie aus dem Cookie */
  filter: InhaltsFilter;
  admin: boolean;
}

export const sessionSecret = (): string | null => {
  const s = process.env.FOYER_SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
};

/** Cookie-Optionen: Secure außer in der Entwicklung (dort läuft der Server über http im LAN) und mit FOYER_ALLOW_HTTP=true über http */
export const cookieOptionen = (maxAge: number, path = "/") => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" && !klartextHttp(),
  sameSite: "lax" as const,
  path,
  maxAge,
});
export const sessionCookieOptionen = () => cookieOptionen(SESSION_TTL_S);

/**
 * Ergebnis der Prüfung. `grund` sagt, warum es keine Sitzung gibt: kein gültiges Cookie, Plex-Konto ohne (oder nicht mehr mit)
 * Freigabe, oder der Abgleich mit plex.tv fehlt bzw. ist älter als 6 h. Nur die Anmeldeseite braucht den Grund.
 */
export type Pruefung = { session: Session } | { session: null; grund: "keine" | "kein-zugang" | "abgleich-fehlt" };

async function pruefe(): Promise<Pruefung> {
  // Immer pro Anfrage: ohne Secret (Docker-Build) käme sonst kein Request-Zugriff zustande, Next würde die Seiten beim Build
  // statisch vorrendern (ohne CSP-Nonce, für alle die ausgeloggte Fassung). connection() erzwingt dynamisches Rendern.
  await connection();
  if (fixtureMode()) return { session: { plexId: 1, name: "Demo-Nutzer", thumb: "/fixtures/avatar.webp", libs: fixtures.bibliotheken.map((b) => b.id), filter: KEIN_FILTER, admin: true } };
  return pruefeCookie((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Volle Prüfung auch vor dem Rendern und vor statischen Dateien; benötigt keinen Next-Anfragekontext. */
export async function pruefeCookie(token: string | undefined): Promise<Pruefung> {
  const secret = sessionSecret();
  if (!secret) return { session: null, grund: "keine" };
  const d = verifySession(token, secret);
  if (!d || widerrufen(d.p, d.i)) return { session: null, grund: "keine" };
  try {
    // Freigaben aus plex.tv (Zwischenspeicher 1 h). Ist der letzte erfolgreiche Abgleich älter als 6 h
    // (plex.tv länger nicht erreichbar) oder fehlt er ganz, gibt es keine Sitzung: der Cookie-Stand allein reicht nie.
    const f = await freigaben();
    if (!freigabenFrisch(f.stand, Date.now())) return { session: null, grund: "abgleich-fehlt" };
    const b = await bibliothekenVon(d.p);
    if (!b) return { session: null, grund: "kein-zugang" };
    return { session: { plexId: d.p, name: d.n, thumb: `/img/avatar/${d.p}`, libs: b.libs, filter: b.filter, admin: b.admin } };
  } catch {
    // Konfiguration unvollständig: ohne Abgleich keine Sitzung
    return { session: null, grund: "abgleich-fehlt" };
  }
}

let lesefehlerGemeldet = false;

/** Ohne lesbaren Widerrufsstand gilt die Sitzung als ungültig. */
function widerrufen(plexId: number, ausgestellt: number): boolean {
  try {
    const ab = abgemeldetAb(plexId);
    return ab !== null && ausgestellt <= ab;
  } catch {
    if (!lesefehlerGemeldet) console.error("[session] Sign-out state is not readable");
    lesefehlerGemeldet = true;
    return true;
  }
}

/** Je Anfrage einmal ausgewertet */
export const pruefeSitzung = proAnfrage(pruefe);
export const getSession = proAnfrage(async () => (await pruefeSitzung()).session);
