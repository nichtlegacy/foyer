import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signiertes Cookie (HMAC-SHA256), rein und ohne Next-Abhängigkeiten, damit es sich testen lässt.
 * Aufbau: base64url(JSON).base64url(HMAC). Prüfung in konstanter Zeit, mit Ablauf.
 */
export const SESSION_COOKIE = "foyer_session";
export const PIN_COOKIE = "foyer_pin";
/** Eine Sitzung gilt höchstens 30 Tage, danach neu anmelden. Freigaben gleicht der Server stündlich ab. */
export const SESSION_TTL_S = 30 * 24 * 3600;
export const PIN_TTL_S = 10 * 60;

export interface SessionDaten {
  /** Plex-ID */
  p: number;
  /** Anzeigename */
  n: string;
  /** Freigegebene Bibliotheks-IDs zum Zeitpunkt der Anmeldung */
  l: number[];
  /** Ausgestellt (Unix-Sekunden) */
  i: number;
}

export interface PinDaten {
  id: number;
  code: string;
  w?: string;
  /** Ablauf (Unix-Sekunden) */
  e: number;
}

const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest();

export function signiere(daten: object, secret: string): string {
  const payload = Buffer.from(JSON.stringify(daten)).toString("base64url");
  return `${payload}.${mac(payload, secret).toString("base64url")}`;
}

/** Nutzdaten, wenn Signatur stimmt, sonst null. Ablauf prüfen die Aufrufer (verifySession, verifyPin). */
export function pruefeSignatur(token: string | undefined | null, secret: string): unknown {
  if (!token || secret.length < 32) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), "base64url");
  const expected = mac(payload, secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

const jetzt = () => Math.floor(Date.now() / 1000);

export function erzeugeSession(d: Omit<SessionDaten, "i">, secret: string, now = jetzt()): string {
  return signiere({ ...d, i: now } satisfies SessionDaten, secret);
}

export function verifySession(token: string | undefined | null, secret: string, now = jetzt()): SessionDaten | null {
  const d = pruefeSignatur(token, secret) as Partial<SessionDaten> | null;
  if (!d || typeof d !== "object") return null;
  const { p, n, l, i } = d;
  if (!Number.isInteger(p) || typeof n !== "string" || !Array.isArray(l) || !l.every(Number.isInteger) || typeof i !== "number") return null;
  // Ablauf, und keine Zukunft (Uhrenabweichung bis 60 s toleriert)
  if (now - i >= SESSION_TTL_S || i - now > 60) return null;
  return { p: p!, n, l: l as number[], i };
}

export function erzeugePin(pin: Omit<PinDaten, "e">, secret: string, now = jetzt()): string {
  return signiere({ ...pin, e: now + PIN_TTL_S } satisfies PinDaten, secret);
}

export function verifyPin(token: string | undefined | null, secret: string, now = jetzt()): PinDaten | null {
  const d = pruefeSignatur(token, secret) as Partial<PinDaten> | null;
  if (!d || typeof d !== "object" || !Number.isInteger(d.id) || typeof d.code !== "string" || typeof d.e !== "number" || d.e <= now) return null;
  return { id: d.id!, code: d.code, e: d.e, ...(typeof d.w === "string" ? { w: d.w } : {}) };
}

/** Höchstes Alter des letzten erfolgreichen Freigabe-Abgleichs, mit dem eine Sitzung noch gilt */
export const FREIGABEN_MAX_ALTER_MS = 6 * 3600_000;
export const freigabenFrisch = (stand: string | undefined, jetzt: number) => !!stand && jetzt - Date.parse(stand) <= FREIGABEN_MAX_ALTER_MS;
