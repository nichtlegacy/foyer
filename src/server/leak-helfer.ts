import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Gemeinsame Bausteine der Leck-Tests (`*.leak.test.ts`): Schein-Server auf Loopback und gestartete `next start`-Instanzen gegen den
 * Build aus `npm run build:leak`. Vitest lädt jede Testdatei mit eigenem Modulstand; Ordner, Prozessliste und die Adresse der
 * Schein-plex.tv gehören also je Datei einmal.
 */

/** Ein Pixel, als Antwort der Schein-Server auf Bildabrufe */
export const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export const TESTORDNER = mkdtempSync(join(tmpdir(), "foyer-leak-"));
export const prozesse = new Map<ChildProcess, Promise<unknown>>();
/** Adresse der Schein-plex.tv, die der Test vor dem Start der Instanzen setzt (`PLEX_TV_URL`) */
export const leak = { plexTvUrl: "" };

export async function lausche(s: Server): Promise<string> {
  const bereit = once(s, "listening");
  s.listen(0, "127.0.0.1");
  await bereit;
  const adresse = s.address();
  if (!adresse || typeof adresse === "string") throw new Error("Keine Loopback-Adresse für den Leck-Test");
  return `http://127.0.0.1:${adresse.port}`;
}

/**
 * Next braucht den Port für den Origin schon beim Start. Falls ihn inzwischen jemand belegt, erneut wählen.
 * Jede Instanz hat eine eigene Datenbank und einen eigenen Bildspeicher (`FOYER_DB_PATH` und `FOYER_CACHE_DIR` lassen sich in `werte`
 * überschreiben, z. B. um eine Datenbank in einer zweiten Instanz weiterzubenutzen); `dbPfad` ist die Datei der Instanz.
 */
export async function starteApp(werte: Record<string, string>) {
  const ordner = mkdtempSync(join(TESTORDNER, "app-"));
  for (let versuch = 0; versuch < 3; versuch++) {
    const probe = createServer();
    const basis = await lausche(probe);
    await new Promise<void>((ok, fehler) => probe.close((e) => e ? fehler(e) : ok()));
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FOYER_AUFWAERMEN: "aus",
      FOYER_DATA: "",
      FOYER_DB_PATH: join(ordner, "guide.db"),
      FOYER_CACHE_DIR: join(ordner, "cache"),
      PLEX_TV_URL: leak.plexTvUrl,
      ...werte,
      NODE_ENV: "production",
      FOYER_PUBLIC_URL: basis,
    };
    const prozess = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", new URL(basis).port], {
      env, stdio: ["ignore", "pipe", "pipe"],
    });
    let beendet = false;
    let startfehler = false;
    let belegt = false;
    let bereit = false;
    prozess.on("error", () => { startfehler = true; });
    prozess.stdout.on("data", (chunk: Buffer) => { bereit ||= chunk.includes("Ready in"); });
    prozess.stderr.on("data", (chunk: Buffer) => { belegt ||= chunk.includes("EADDRINUSE"); });
    const ende = new Promise<void>((ok) => prozess.once("close", () => {
      beendet = true;
      prozesse.delete(prozess);
      ok();
    }));
    prozesse.set(prozess, ende);
    const bis = Date.now() + 60_000;
    while (Date.now() < bis && !beendet && !startfehler) {
      if (bereit) {
        try {
          const res = await fetch(`${basis}/api/health`, { signal: AbortSignal.timeout(1000), redirect: "manual" });
          const text = await res.text();
          if (res.ok && JSON.parse(text).status === "ok") return { basis, prozess, dbPfad: env.FOYER_DB_PATH! };
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    prozess.kill();
    await ende;
    if (!belegt) throw new Error(`Next-Instanz für den Leck-Test nicht erreichbar (Status ${prozess.exitCode ?? prozess.signalCode})`);
  }
  throw new Error("Keine freie Loopback-Adresse für Next gefunden");
}

/** Beendet eine gestartete Instanz und wartet auf ihr Ende (der Port und die Datenbank sind danach frei) */
export async function beende(prozess: ChildProcess | undefined) {
  if (!prozess) return;
  const ende = prozesse.get(prozess);
  prozess.kill();
  await ende;
}

/** Am Ende der Testdatei: alle Instanzen beenden und den Ordner entfernen */
export async function raeumeAuf() {
  for (const prozess of prozesse.keys()) prozess.kill();
  await Promise.all(prozesse.values());
  rmSync(TESTORDNER, { recursive: true, force: true });
}

export const jsonAntwort = (res: ServerResponse, x: unknown) => res.setHeader("content-type", "application/json").end(JSON.stringify(x));
export const koerper = (req: IncomingMessage) =>
  new Promise<string>((ok) => {
    let t = "";
    req.on("data", (c) => (t += c));
    req.on("end", () => ok(t));
  });
