import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Startprüfung gegen den fertigen Build (`npm run build:leak && npm run test:leak`): ungültige Konfiguration beendet den
 * Prozess mit Exit-Code ≠ 0 und einer Meldung ohne Werte; FOYER_ALLOW_HTTP=true erlaubt eine http-Adresse und warnt dabei.
 */
const GEHEIM = ["PLEX_TOKEN", "TAUTULLI_KEY", "FOYER_SESSION_SECRET"].map((k) => process.env[k]!);

const freierPort = () =>
  new Promise<number>((ok, fehler) => {
    const s = createServer().once("error", fehler).listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

/** Startet `next start`; liefert die Ausgabe und, sobald er endet, den Exit-Code. */
function starte(env: Record<string, string | undefined>, port: number) {
  const kind = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(port)], {
    env: { ...process.env, FOYER_AUFWAERMEN: "aus", FOYER_DATA: "", FOYER_CONFIG: "/nonexistent/foyer.yaml", FOYER_DB_PATH: join(mkdtempSync(join(tmpdir(), "foyer-start-db-")), "guide.db"), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let ausgabe = "";
  kind.stdout.on("data", (d) => (ausgabe += d));
  kind.stderr.on("data", (d) => (ausgabe += d));
  const ende = new Promise<number | null>((ok) => kind.once("exit", ok));
  return { kind, ende, ausgabe: () => ausgabe };
}

async function warteAufHealth(port: number): Promise<boolean> {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return true;
    } catch {
      // noch nicht bereit
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

describe("Startprüfung im echten Server", () => {
  it("fehlende Variable: Exit-Code ≠ 0, Meldung nennt den Namen, nie Werte", async () => {
    const s = starte({ PLEX_TOKEN: "" }, await freierPort());
    const code = await Promise.race([s.ende, new Promise<"zeit">((r) => setTimeout(r, 60_000, "zeit"))]);
    if (code === "zeit") s.kind.kill();
    expect(code).not.toBe("zeit");
    expect(code).not.toBe(0);
    expect(s.ausgabe()).toContain("Missing or invalid environment variables: PLEX_TOKEN");
    for (const g of GEHEIM) expect(s.ausgabe()).not.toContain(g);
  });

  it("http-Adresse ohne FOYER_ALLOW_HTTP: Exit-Code ≠ 0, Meldung nennt FOYER_PUBLIC_URL", async () => {
    const s = starte({ FOYER_PUBLIC_URL: "http://192.168.1.10:3310" }, await freierPort());
    const code = await Promise.race([s.ende, new Promise<"zeit">((r) => setTimeout(r, 60_000, "zeit"))]);
    if (code === "zeit") s.kind.kill();
    expect(code).not.toBe("zeit");
    expect(code).not.toBe(0);
    expect(s.ausgabe()).toContain("FOYER_PUBLIC_URL");
  });

  it("http-Adresse mit FOYER_ALLOW_HTTP=true: Server läuft und warnt", async () => {
    const port = await freierPort();
    const s = starte({ FOYER_PUBLIC_URL: "http://192.168.1.10:3310", FOYER_ALLOW_HTTP: "true" }, port);
    try {
      expect(await warteAufHealth(port)).toBe(true);
      expect(s.ausgabe()).toContain("[security] FOYER_ALLOW_HTTP=true");
    } finally {
      s.kind.kill();
    }
  });
});
