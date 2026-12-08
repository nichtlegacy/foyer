import "server-only";
import { z } from "zod";
import type { Dienst, Fenster } from "@/lib/typen";
import { cache } from "./cache";
import { config } from "./config";
import { abruf, leseJson, leseText, parallel, QuelleFehler } from "./http";
import { instanz } from "./instanz";

/**
 * Uptime Kuma, öffentliche API der Statusseite (kein Schlüssel):
 * - aktueller Zustand aus /api/status-page/heartbeat/<slug>
 * - 24 Std., 7 und 30 Tage aus den Badges /api/badge/<id>/uptime/<stunden>. Die Badges liefern nur kumulative
 *   Fenster (Verfügbarkeit der letzten n Stunden); die Balken ergeben sich daraus: Wert_n = U(n)·n − U(n−1)·(n−1).
 */

/** Die Monitore, die die Website zeigt: nur `kuma.dienste` aus foyer.yaml (keine automatische Erkennung, keine festen IDs) */
export const kumaDienste = () => instanz().kuma.dienste;

/** Balken je Fenster: Anzahl und Stunden pro Balken */
const FENSTER: Record<Fenster, { balken: number; stunden: number }> = {
  "24h": { balken: 24, stunden: 1 },
  "7d": { balken: 7, stunden: 24 },
  "30d": { balken: 30, stunden: 24 },
};

const runde = (x: number) => Math.round(Math.min(100, Math.max(0, x)) * 100) / 100;

/**
 * `n` Balken, ältester zuerst, jeder über `stunden` Stunden, aus der kumulativen Verfügbarkeit U(h) in Prozent
 * (Mittel der letzten h Stunden). Balken k (von jetzt zurück) = (U(k·s)·k·s − U((k−1)·s)·(k−1)·s) / s.
 */
export function balken(u: (stunden: number) => number, n: number, stunden: number): number[] {
  const out: number[] = [];
  const summe = (h: number) => (h === 0 ? 0 : u(h) * h);
  for (let k = n; k >= 1; k--) out.push(runde((summe(k * stunden) - summe((k - 1) * stunden)) / stunden));
  return out;
}

/** Alle Stunden-Fenster, die für 24 Balken à 1 Std. und 30 Balken à 24 Std. gebraucht werden (7 Tage steckt in den 30) */
export const BENOETIGTE_STUNDEN = [...new Set([...Array.from({ length: 24 }, (_, i) => i + 1), ...Array.from({ length: 30 }, (_, i) => (i + 1) * 24)])];

export function fensterAus(u: (stunden: number) => number): NonNullable<Dienst["fenster"]> {
  const out = {} as NonNullable<Dienst["fenster"]>;
  for (const [name, f] of Object.entries(FENSTER) as [Fenster, (typeof FENSTER)[Fenster]][]) {
    out[name] = { pct: runde(u(f.balken * f.stunden)), bars: balken(u, f.balken, f.stunden) };
  }
  return out;
}

const BADGE = /Uptime \((\d+)h\): ([\d.]+)%/;

/** Prozentwert aus dem SVG-Titel eines Badges */
export function parseBadge(svg: string): number {
  const m = BADGE.exec(svg);
  if (!m) throw new QuelleFehler("Uptime Kuma: Badge ohne Wert");
  return Number(m[2]);
}

const url = (path: string) => {
  const u = config().KUMA_URL;
  if (!u) throw new QuelleFehler("Uptime Kuma: nicht eingerichtet");
  return new URL(path, u);
};

/**
 * Verfügbarkeit je Dienst und Fenster (10 min). Fehlt bei einem Monitor ein Badge, ist nur dieser Dienst „unbekannt“ (null),
 * die übrigen bleiben. Erst wenn kein Monitor eine Messung liefert, scheitert der Abruf (dann bleibt der letzte gute Stand).
 */
export const verfuegbarkeit = () =>
  cache.hole<Record<string, Dienst["fenster"] | null>>("kuma:fenster", 10 * 60_000, async () => {
    const ids = kumaDienste().map((d) => d.id);
    const paare = ids.flatMap((id) => BENOETIGTE_STUNDEN.map((h) => [id, h] as const));
    const werte = await parallel(paare, 16, async ([id, h]) => {
      try {
        const res = await abruf("Uptime Kuma", url(`/api/badge/${encodeURIComponent(id)}/uptime/${h}`), {}, 8_000);
        return parseBadge(await leseText("Uptime Kuma", res));
      } catch {
        return null;
      }
    });
    const je = new Map<string, Map<number, number | null>>();
    paare.forEach(([id, h], i) => (je.get(id) ?? je.set(id, new Map()).get(id)!).set(h, werte[i]));
    const aus = Object.fromEntries(ids.map((id) => [id, fensterVon(je.get(id)!)]));
    if (Object.values(aus).every((f) => f === null)) throw new QuelleFehler("Uptime Kuma: keine Messung");
    return aus;
  });

/** Alle Stunden-Fenster eines Monitors da: Balken und Prozent; fehlt eines, ist der Monitor unbekannt */
export function fensterVon(je: ReadonlyMap<number, number | null>): Dienst["fenster"] | null {
  const alle = BENOETIGTE_STUNDEN.every((h) => typeof je.get(h) === "number");
  return alle ? fensterAus((h) => je.get(h) as number) : null;
}

const heartbeatSchema = z.object({ heartbeatList: z.record(z.string(), z.unknown()) });
const beats = z.array(z.object({ status: z.number() }));

/**
 * Zustand je Monitor aus der Heartbeat-Antwort. Status 1 = up, 3 = Wartung zählt nicht als Ausfall. Fehlt ein Monitor oder
 * ist sein Eintrag unbrauchbar, ist nur dieser „unbekannt“; die übrigen zählen.
 */
export function zustaende(roh: unknown, ids: readonly string[]): Record<string, Dienst["aktuell"]> {
  const h = heartbeatSchema.parse(roh).heartbeatList;
  return Object.fromEntries(
    ids.map((id) => {
      const p = beats.safeParse(h[id]);
      const letzter = p.success ? p.data.at(-1) : undefined;
      return [id, !letzter ? "unbekannt" : letzter.status === 1 || letzter.status === 3 ? "up" : "down"] as const;
    }),
  );
}

/** Aktueller Zustand je Dienst aus dem letzten Heartbeat (60 s) */
export const aktuell = () =>
  cache.hole<Record<string, Dienst["aktuell"]>>("kuma:jetzt", 60_000, async () => {
    const res = await abruf("Uptime Kuma", url(`/api/status-page/heartbeat/${encodeURIComponent(config().KUMA_SLUG ?? "")}`), {}, 8_000);
    return zustaende(await leseJson("Uptime Kuma", res), kumaDienste().map((d) => d.id));
  });
