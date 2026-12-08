import "server-only";
import { z } from "zod";
import { LOCALES, type Locale } from "@/i18n/locales";
import { httpUrl } from "./http-url";

const proxyAnzahl = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative()).default(1);

/** Bei ungültiger Konfiguration keine Weiterleitungsheader für das Rate-Limit verwenden. */
export function trustedProxies(): number {
  const r = proxyAnzahl.safeParse(process.env.FOYER_TRUSTED_PROXIES || undefined);
  return r.success ? r.data : 0;
}

/**
 * Konfiguration nur aus der Umgebung (siehe .env.example); alles Sichtbare steht in foyer.yaml (instanz.ts). Wird erst beim
 * ersten Zugriff geprüft, damit Build und FOYER_DATA=fixtures ohne jede Variable laufen. Fehlermeldungen nennen nur Variablennamen.
 */
/** Sprache der Oberfläche und Zeitzone, getrennt: Zahlen und Texte folgen FOYER_LOCALE, Uhrzeiten und Tagesgrenzen FOYER_TIMEZONE. */
const zeitzoneOk = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};
const spracheFelder = {
  FOYER_LOCALE: z.enum(LOCALES).default("de"),
  FOYER_TIMEZONE: z.string().min(1).refine(zeitzoneOk).default("Europe/Berlin"),
};

const schema = z.object({
  ...spracheFelder,
  PLEX_URL: httpUrl,
  PLEX_TOKEN: z.string().min(1),
  /** Nur für Tests ändern (Leck-Test mit Schein-plex.tv) */
  PLEX_TV_URL: httpUrl.default("https://plex.tv"),
  /** Optional: sonst beim ersten Zugriff aus /identity gelesen */
  PLEX_MACHINE_ID: z.string().min(1).optional(),
  TAUTULLI_URL: httpUrl,
  TAUTULLI_KEY: z.string().min(1),
  /** Optional, nur beide zusammen: Statusseite von Uptime Kuma (kein Standard-Slug) */
  KUMA_URL: httpUrl.optional(),
  KUMA_SLUG: z.string().min(1).optional(),
  /** Optional, nur beide zusammen: „Zuletzt gewünscht“ und Wunschlisten (Seerr, nur lesend) */
  SEERR_URL: httpUrl.optional(),
  SEERR_KEY: z.string().min(1).optional(),
  FOYER_SESSION_SECRET: z.string().min(32),
  FOYER_PUBLIC_URL: z.string().min(1),
  /** Nur `true` erlaubt in Produktion eine http://-Adresse (Klartext im LAN, siehe docs/install.md); alles andere außer `false` ist ein Fehler */
  FOYER_ALLOW_HTTP: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  FOYER_TRUSTED_PROXIES: proxyAnzahl,
  /** `false` sperrt das Speichern in der Weboberfläche (Einstellungen nur lesend); gespeicherte Einstellungen gelten weiter */
  FOYER_SETTINGS_UI: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  /** Pfad zu foyer.yaml (instanz.ts liest ihn selbst, damit der Fixture-Modus ohne Umgebung läuft); Standard ./foyer.yaml */
  FOYER_CONFIG: z.string().min(1).optional(),
  FOYER_CACHE_DIR: z.string().min(1).optional(),
  /** Budget des Bild-Caches in MB (Standard 1024) */
  FOYER_CACHE_MAX_MB: z.coerce.number().int().positive().default(1024),
  /** "aus": Zwischenspeicher nicht beim Start und im Takt wärmen (aufwaermen.ts); nur für den Leck-Test, der die Abrufe zählt */
  FOYER_AUFWAERMEN: z.enum(["an", "aus"]).default("an"),
}).superRefine((c, ctx) => {
  // Paarregeln und Herkunft der öffentlichen Adresse; gemeldet wird nur der Variablenname
  const paar = (a: keyof typeof c, b: keyof typeof c) => {
    if ((c[a] === undefined) !== (c[b] === undefined)) ctx.addIssue({ code: "custom", path: [c[a] === undefined ? a : b], message: "nur zusammen" });
  };
  paar("KUMA_URL", "KUMA_SLUG");
  paar("SEERR_URL", "SEERR_KEY");
  if (!oeffentlicheUrlOk(c.FOYER_PUBLIC_URL, undefined, c.FOYER_ALLOW_HTTP)) ctx.addIssue({ code: "custom", path: ["FOYER_PUBLIC_URL"], message: "Origin ohne Pfad" });
});

/**
 * Origin ohne Pfad, Anfrage, Fragment und Zugangsdaten. In Produktion nur https; http bleibt für die lokale Entwicklung
 * und den Leck-Test (Loopback), weil eine Loopback-Adresse nie öffentlich ist, und für Betreiber, die es mit
 * FOYER_ALLOW_HTTP=true ausdrücklich erlauben (beliebiger Host).
 */
export function oeffentlicheUrlOk(wert: string, produktion = process.env.NODE_ENV === "production", erlaubeHttp = process.env.FOYER_ALLOW_HTTP === "true"): boolean {
  let u: URL;
  try {
    u = new URL(wert);
  } catch {
    return false;
  }
  if (u.pathname !== "/" || u.search || u.hash || u.username || u.password || wert.includes("?") || wert.includes("#")) return false;
  if (u.protocol === "https:") return true;
  if (u.protocol !== "http:") return false;
  return !produktion || erlaubeHttp || ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
}

/**
 * Darf die Weboberfläche Einstellungen speichern? Standard ja (leer = Standard); nur `true` oder leer erlaubt es, jeder andere Wert
 * sperrt (fail closed; der Start meldet einen ungültigen Wert ohnehin). Sperrt nur das Schreiben: Gespeichertes gilt weiter.
 */
export const einstellungenSchreibbar = (env: Record<string, string | undefined> = process.env): boolean => !env.FOYER_SETTINGS_UI || env.FOYER_SETTINGS_UI === "true";

/**
 * Sitzung im Klartext: FOYER_ALLOW_HTTP=true und eine http://-Adresse. Nur dann verlieren Cookies das Secure-Flag
 * (ein Browser würde sie über http sonst verwerfen); hinter https bleibt es auch mit FOYER_ALLOW_HTTP=true gesetzt.
 */
export const klartextHttp = (env: Record<string, string | undefined> = process.env): boolean =>
  env.FOYER_ALLOW_HTTP === "true" && !!env.FOYER_PUBLIC_URL?.startsWith("http://");

/** `FOYER_PUBLIC_URL` ist nach der Prüfung ein Origin (ohne abschließenden Schrägstrich). */
export type Config = z.infer<typeof schema>;

export class ConfigError extends Error {
  /** Namen der fehlenden oder ungültigen Variablen (nie Werte) */
  constructor(message: string, readonly namen: string[] = []) {
    super(message);
  }
}

/**
 * Testdaten statt Quellen, dabei gilt jeder Besucher als angemeldeter Admin. Deshalb nie in Produktion:
 * dort (NODE_ENV=production, also `next start` und das Image) wird FOYER_DATA ignoriert.
 * Läuft auch im Proxy (Node-Runtime, siehe proxy.ts): nur `process.env`, keine Importe außer Typen.
 */
export const fixtureMode = () => process.env.FOYER_DATA === "fixtures" && process.env.NODE_ENV !== "production";

/**
 * Nur Sprache und Zeitzone, ohne die übrigen Pflichtvariablen: der Fixture-Modus und der Build laufen ohne Zugänge, brauchen
 * aber Texte. Ungültige Werte werfen ConfigError mit dem Variablennamen, nie mit dem Wert.
 */
export function spracheConfig(env: Record<string, string | undefined> = process.env): { locale: Locale; zeitzone: string } {
  const r = z.object(spracheFelder).safeParse(Object.fromEntries(Object.entries(env).filter(([, wert]) => wert !== "")));
  if (!r.success) {
    const namen = [...new Set(r.error.issues.map((i) => String(i.path[0])))];
    throw new ConfigError(`Konfiguration unvollständig: ${namen.join(", ")}`, namen);
  }
  return { locale: r.data.FOYER_LOCALE, zeitzone: r.data.FOYER_TIMEZONE };
}

/** Wirft ConfigError mit den Namen der fehlenden oder ungültigen Variablen, nie mit Werten. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const r = schema.safeParse(Object.fromEntries(Object.entries(env).filter(([, wert]) => wert !== "")));
  if (!r.success) {
    const namen = [...new Set(r.error.issues.map((i) => String(i.path[0])))];
    throw new ConfigError(`Konfiguration unvollständig: ${namen.join(", ")}`, namen);
  }
  return { ...r.data, FOYER_PUBLIC_URL: new URL(r.data.FOYER_PUBLIC_URL).origin };
}

let memo: Config | undefined;
/** Wie loadConfig, aber einmal je Prozess */
export const config = (): Config => (memo ??= loadConfig());

/** Nur für Tests */
export const _resetConfig = () => {
  memo = undefined;
};
