import "server-only";

/** Fehler einer Quelle mit einer Meldung, die ohne Bedenken im UI stehen darf (keine URLs, keine Schlüssel). */
export class QuelleFehler extends Error {}

/**
 * Body bis `max` Bytes, länger: null. Liest stückweise und bricht beim Überschreiten ab (Content-Length fehlt oft).
 */
export async function readCapped(res: Response, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(res.headers.get("content-length") ?? 0) > max) {
    await res.body?.cancel();
    return null;
  }
  const reader = res.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        return null;
      }
    }
  } finally {
    reader?.releaseLock();
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

const MAX_JSON = 20 * 1024 * 1024;

/** fetch mit Timeout; Fehler ohne URL (auch Netzwerkfehler tragen sie sonst in `cause`). */
export async function abruf(name: string, url: URL | string, init: RequestInit = {}, timeoutMs = 10_000): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new QuelleFehler(`${name} nicht erreichbar`);
  }
}

/** Antwort als JSON; alles außer 2xx und gültigem JSON wird zu einer QuelleFehler. */
export async function leseJson(name: string, res: Response): Promise<unknown> {
  if (!res.ok) {
    await res.body?.cancel();
    throw new QuelleFehler(`${name} antwortet mit ${res.status}`);
  }
  const body = await readCapped(res, MAX_JSON);
  if (!body) throw new QuelleFehler(`${name}: Antwort zu groß`);
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new QuelleFehler(`${name}: ungültige Antwort`);
  }
}

export async function leseText(name: string, res: Response): Promise<string> {
  if (!res.ok) {
    await res.body?.cancel();
    throw new QuelleFehler(`${name} antwortet mit ${res.status}`);
  }
  const body = await readCapped(res, MAX_JSON);
  if (!body) throw new QuelleFehler(`${name}: Antwort zu groß`);
  return new TextDecoder().decode(body);
}

/**
 * Höchstens `n` gleichzeitige Aufrufe von `fn` (Warteschlange in Reihenfolge), je Quelle einmal anlegen.
 * Hintergrund: Tautulli (CherryPy) antwortet bei vielen offenen Verbindungen mit `Connection: close`; endet so ein langer Body, während
 * undici wegen Gegendruck pausiert, wirft undici 7.29 (Node 24.21) beim Socket-Ende `assert(!this.paused)` als uncaughtException
 * (nodejs/undici#5360). Wenige Verbindungen gleichzeitig halten Tautulli bei Keep-Alive.
 */
export function begrenzt(n: number) {
  let aktiv = 0;
  const warten: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (aktiv >= n) await new Promise<void>((weiter) => warten.push(weiter));
    else aktiv++;
    try {
      return await fn();
    } finally {
      const naechster = warten.shift();
      if (naechster) naechster();
      else aktiv--;
    }
  };
}

/** Höchstens `n` Aufgaben gleichzeitig, Reihenfolge der Ergebnisse bleibt. */
export async function parallel<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}
