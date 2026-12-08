import { NextResponse, type NextRequest } from "next/server";
import { sichererPfad } from "@/lib/onboarding";
import { fixtureMode, oeffentlicheUrlOk } from "@/server/config";
import { pruefeCookie } from "@/server/session";
import { SESSION_COOKIE, verifySession } from "@/server/sitzung";

/** Nur Dateien für Anmeldung und neutrale App-Metadaten, keine Verzeichnisfreigaben in public/. */
export function istOeffentlich(pfad: string, methode: string): boolean {
  if (methode === "POST") return ["/api/auth/pin", "/api/auth/pruefen", "/api/auth/logout"].includes(pfad);
  if (methode !== "GET" && methode !== "HEAD") return false;
  return ["/login", "/login/fertig", "/api/health",
    "/favicon.ico", "/icon.svg", "/apple-icon.png", "/manifest.webmanifest", "/robots.txt", "/opengraph-image.png",
    "/marken/plex.svg"].includes(pfad)
    || /^\/icon-[a-z0-9-]+\.png$/.test(pfad)
    // Der Bildoptimierer ist kein statisches Next-Asset: er könnte geschützte public/-Bilder ausliefern.
    || pfad.startsWith("/_next/static/")
    || (process.env.NODE_ENV === "development" && pfad === "/_next/webpack-hmr");
}

/** Query-Parameter bleiben erhalten, Next-interne RSC-Kennungen reisen nicht zum Login. */
export function anmeldeZiel(url: URL): string {
  const ziel = new URL(url);
  ziel.searchParams.delete("_rsc");
  return `/login?next=${encodeURIComponent(sichererPfad(ziel.pathname + ziel.search) ?? "/")}`;
}

/** Erste Schicht: Signatur und Ablauf prüfen, ohne Konfiguration geschlossen bleiben. */
export function hatSitzung(cookie: string | undefined): boolean {
  if (fixtureMode()) return true;
  const secret = process.env.FOYER_SESSION_SECRET;
  return !!secret && !!verifySession(cookie, secret);
}

function gesperrt(request: NextRequest): NextResponse {
  const pfad = request.nextUrl.pathname;
  const seite = ["GET", "HEAD"].includes(request.method) && !/^\/(?:api|img|wunschbild|_next)(?:\/|$)/.test(pfad)
    && !pfad.split("/").pop()?.includes(".") && !/^\/(?:anleitungen|onboarding|marken|fixtures)(?:\/|$)/.test(pfad);
  const res = seite
    ? NextResponse.redirect(new URL(anmeldeZiel(request.nextUrl), request.url))
    : new NextResponse(null, { status: pfad.startsWith("/api/") ? 401 : 404 });
  res.headers.set("cache-control", "private, no-store");
  return res;
}

/**
 * Sicherheitskopf für jede Seite: CSP mit Nonce (alle Seiten rendern dynamisch, siehe docs/architecture.md),
 * dazu Schutz vor fremden Schreibanfragen (CSRF über Origin).
 */
export async function proxy(request: NextRequest) {
  // Platzhalterbilder aus public/fixtures nur im Fixture-Modus der Entwicklung, nie in Produktion
  if (request.nextUrl.pathname.startsWith("/fixtures/") && !fixtureMode()) {
    return new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && isCrossSite(request)) {
    return NextResponse.json({ error: "Nur vom Guide selbst" }, { status: 403 });
  }
  const pfad = request.nextUrl.pathname;
  if (!istOeffentlich(pfad, request.method)) {
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (!hatSitzung(token)) return gesperrt(request);
    // Layouts werden bei Client-Navigation nicht immer ausgeführt; RSC und public/ brauchen die volle Prüfung hier.
    if (!fixtureMode() && !(await pruefeCookie(token)).session) return gesperrt(request);
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Inline-Stilattribute (Balkenhöhen, Markenfarben) brauchen unsafe-inline; Skripte bleiben streng
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // plex.tv: der Browser legt die Anmelde-PIN selbst an (sonst zeigt Plex die Adresse des Servers, siehe docs/security-design.md)
    "connect-src 'self' https://plex.tv",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  // Vom Client gesetzte Werte immer überschreiben; das Layout darf nur diesen Pfad zur Ausnahmeprüfung benutzen.
  headers.set("x-foyer-pfad", pfad);
  headers.set("x-foyer-ziel", anmeldeZiel(request.nextUrl));
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  res.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  res.headers.set("x-content-type-options", "nosniff");
  res.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  return res;
}

/**
 * Schreibende Anfragen müssen zum konfigurierten Origin passen. Bei `Origin: null` (Formular mit
 * Referrer-Policy `no-referrer`) muss der Browser `Sec-Fetch-Site: same-origin` melden.
 */
export function isCrossSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin === null) return site === "same-site" || site === "cross-site";
  if (origin === "null") return site !== "same-origin";
  const basis = process.env.FOYER_PUBLIC_URL;
  if (basis && oeffentlicheUrlOk(basis)) return origin !== new URL(basis).origin;
  return !fixtureMode() || origin !== request.nextUrl.origin;
}

// Auch Dateien, unbekannte Routen und Prefetch-/RSC-Anfragen durchlaufen die Sperre.
export const config = { matcher: "/:path*" };
