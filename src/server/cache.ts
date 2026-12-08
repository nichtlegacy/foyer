import type { Quelle } from "@/lib/typen";
import { QuelleFehler } from "./http";

/**
 * Zwischenspeicher im Arbeitsspeicher (docs/architecture.md → Data and caching):
 * - Haltezeit je Schlüssel; danach wird der alte Stand sofort geliefert und im Hintergrund erneuert.
 * - Gleichzeitige Anfragen teilen sich einen Abruf.
 * - Schlägt ein Abruf fehl, bleibt der letzte gute Stand erhalten und kommt als { ok: false, data, stand } zurück,
 *   bis ein Abruf gelingt. Nach einem Fehler wird frühestens nach `RETRY_MS` neu versucht.
 * - Jeder Abruf hat ein Zeitlimit. Nichts wirft.
 * - Ist der Speicher voll, fliegt der am längsten ungenutzte Schlüssel raus (LRU: jeder Zugriff rückt ihn nach hinten).
 */
export const RETRY_MS = 30_000;
const MAX_EINTRAEGE = 5000;

interface Eintrag<T> {
  data?: T;
  at?: number;
  fehler?: string;
  retryAt?: number;
  laufend?: Promise<void>;
}

export interface CacheOptionen {
  /** Zeitlimit je Abruf in ms (Standard 15 s) */
  timeoutMs?: number;
  /**
   * Für Sicherheitsrelevantes (Inhaltsfilter): nie einen Stand älter als die Haltezeit liefern. Ist er abgelaufen, wartet
   * der Aufrufer auf die Erneuerung; scheitert sie, kommt { ok: false } ohne Daten (fail closed) statt des alten Stands.
   */
  streng?: boolean;
  now?: () => number;
}

export class Cache {
  private map = new Map<string, Eintrag<unknown>>();
  constructor(private max = MAX_EINTRAEGE) {}

  get size() {
    return this.map.size;
  }

  vergiss(key: string) {
    this.map.delete(key);
  }

  clear() {
    this.map.clear();
  }

  /** Setzt einen frisch geholten Stand (z. B. nach einem erzwungenen Abruf beim Login), ohne einen laufenden Abruf zu stören. */
  setze<T>(key: string, data: T, now = Date.now()) {
    const e = (this.map.get(key) as Eintrag<T> | undefined) ?? {};
    // Nie einen jüngeren Stand durch einen älteren ersetzen (`now` kann der Zeitpunkt eines früheren Abrufs sein)
    if (e.at !== undefined && e.at > now) return;
    Object.assign(e, { data, at: now, fehler: undefined, retryAt: undefined });
    this.map.set(key, e);
  }

  async hole<T>(key: string, ttlMs: number, abruf: (signal: AbortSignal) => Promise<T>, opt: CacheOptionen = {}): Promise<Quelle<T>> {
    const now = opt.now ?? Date.now;
    let e = this.map.get(key) as Eintrag<T> | undefined;
    if (e) {
      // LRU: Treffer ans Ende der Einfügereihenfolge
      this.map.delete(key);
      this.map.set(key, e);
    } else {
      e = {};
      this.map.set(key, e);
      if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
    }
    const alt = e.at !== undefined && now() - e.at >= ttlMs;
    const frisch = e.at !== undefined && !alt;
    const gesperrt = e.fehler !== undefined && e.retryAt !== undefined && now() < e.retryAt;
    if (!frisch && !e.laufend && !gesperrt) {
      // ohne Stand wartet der Aufrufer auf den Abruf, mit altem Stand läuft er im Hintergrund
      e.laufend = this.erneuere(e, abruf, opt);
    }
    if (e.at === undefined || (opt.streng && !frisch)) {
      await e.laufend;
    }
    if (opt.streng && (e.at === undefined || e.fehler || now() - e.at >= ttlMs)) return { ok: false, fehler: e.fehler ?? "Stand abgelaufen" };
    const stand = e.at === undefined ? undefined : new Date(e.at).toISOString();
    if (e.at !== undefined && !e.fehler) return { ok: true, data: e.data as T, stand: stand! };
    if (e.at !== undefined) return { ok: false, fehler: e.fehler!, data: e.data as T, stand };
    return { ok: false, fehler: e.fehler ?? "Abruf fehlgeschlagen" };
  }

  private async erneuere<T>(e: Eintrag<T>, abruf: (signal: AbortSignal) => Promise<T>, opt: CacheOptionen): Promise<void> {
    const now = opt.now ?? Date.now;
    const signal = AbortSignal.timeout(opt.timeoutMs ?? 15_000);
    try {
      // Zeitlimit auch für Abrufe, die das Signal ignorieren
      const data = await Promise.race([
        abruf(signal),
        new Promise<never>((_, rej) => signal.addEventListener("abort", () => rej(new Error("Zeitüberschreitung")), { once: true })),
      ]);
      e.data = data;
      e.at = now();
      e.fehler = undefined;
      e.retryAt = undefined;
    } catch (err) {
      // Meldungen von QuelleFehler (ohne URL und Schlüssel) dürfen durch, alles andere bleibt allgemein
      e.fehler = err instanceof QuelleFehler ? err.message : err instanceof Error && err.message === "Zeitüberschreitung" ? "Quelle antwortet nicht rechtzeitig" : "Abruf fehlgeschlagen";
      e.retryAt = now() + RETRY_MS;
      console.error(`[cache] Fetch failed: ${e.fehler}`);
    } finally {
      e.laufend = undefined;
    }
  }
}

/**
 * Gemeinsamer Zwischenspeicher des Prozesses. Auf globalThis, weil Next.js Seiten, Route-Handler und instrumentation.ts
 * getrennt bündelt: ein Modul-Singleton wäre je Bündel ein eigener Speicher (jede Quelle würde mehrfach abgefragt,
 * das Aufwärmen käme den Seiten nicht zugute).
 */
const global = globalThis as { __foyerCache?: Cache };
export const cache = (global.__foyerCache ??= new Cache());

/** Meldung einer fehlgeschlagenen Quelle, sonst leer */
export const fehlerText = (q: Quelle<unknown>) => (q.ok ? "" : q.fehler);
