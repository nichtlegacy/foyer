import { trustedProxies } from "./config";

/** Rate-Begrenzung je IP (Token-Eimer im Arbeitsspeicher). */
interface Eimer {
  tokens: number;
  at: number;
}

export class RateLimit {
  private eimer = new Map<string, Eimer>();
  /** @param kapazitaet Stoß, @param proSekunde Nachfüllrate */
  constructor(private kapazitaet: number, private proSekunde: number, private max = 10_000) {}

  erlaubt(key: string, now = Date.now()): boolean {
    let e = this.eimer.get(key);
    if (!e) {
      e = { tokens: this.kapazitaet, at: now };
      if (this.eimer.size >= this.max) this.eimer.delete(this.eimer.keys().next().value as string);
    } else {
      e.tokens = Math.min(this.kapazitaet, e.tokens + ((now - e.at) / 1000) * this.proSekunde);
      e.at = now;
    }
    this.eimer.delete(key);
    this.eimer.set(key, e);
    if (e.tokens < 1) return false;
    e.tokens -= 1;
    return true;
  }
}

export function clientIp(headers: Headers): string {
  const anzahl = trustedProxies();
  if (!anzahl) return "unbekannt";
  // Vertrauenswürdige Weiterleitungen hängen Adressen rechts an.
  const kette = headers.get("x-forwarded-for")?.split(",").map((ip) => ip.trim()).filter(Boolean) ?? [];
  return kette[Math.max(0, kette.length - anzahl)] ?? "unbekannt";
}
