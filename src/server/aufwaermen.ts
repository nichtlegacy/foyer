import "server-only";
import { KEIN_FILTER, type InhaltsFilter } from "@/lib/inhaltsfilter";
import { bibliothekenInfo } from "./bibliotheken";
import { config, fixtureMode } from "./config";
import * as daten from "./daten";
import { freigaben, sektionen, type Freigaben } from "./plex";
import type { Session } from "./session";
import { verwaltung } from "./verwaltung";
import { verwaltungServer } from "./verwaltung-server";
import { bibliothekZahlen, spitzeGleichzeitig, streamsJetzt, verlaufAlle, wiedergabenProTag } from "./tautulli";

/**
 * Wärmt den Zwischenspeicher beim Start und hält ihn warm (docs/architecture.md → Loading and performance).
 * Ohne das zahlt der erste Besucher nach jedem Start die ganze Kaltlaufzeit (Freigaben von plex.tv, Status, Serien-Größen: bis zu 9 s).
 * Gewärmt wird nur, was für mehrere Personen gleich ist (Bibliotheken, Neu, Sammlungen, Beliebt, Kennzahlen, Status, Verwaltung), je einmal
 * für jede Kombination aus Bibliotheken und Inhaltsfilter, die es in den Freigaben gibt, dazu die Server-Statistik (30 und 365 Tage; ohne
 * `user_id`, anonym, für alle gleich: nur die Rohquellen und Plex-Metadaten landen im Zwischenspeicher, die Ausgabe wird verworfen).
 * Nichts Persönliches (Geräte, eigene Statistik).
 * Alles läuft über dieselben Funktionen wie die Seiten, also mit denselben Haltezeiten: ein Durchlauf fragt nur ab, was abgelaufen ist.
 */
const TAKT_MS = 2 * 60_000;
const MAX_KOMBINATIONEN = 12;

/** Eine Sitzung ohne Person je Kombination aus Bibliotheken und Filter; `alle` für Freigaben mit allen Bibliotheken */
export function kombinationen(f: Freigaben, alle: number[]): Session[] {
  const je = new Map<string, Session>();
  const neu = (libs: number[], filter: InhaltsFilter, admin: boolean) => {
    const l = [...libs].sort((a, b) => a - b);
    je.set(JSON.stringify([l, filter]), { plexId: 0, name: "", libs: l, filter, admin });
  };
  neu(alle, KEIN_FILTER, true);
  for (const [id, libs] of Object.entries(f.nutzer)) neu(libs ?? alle, f.filter[Number(id)] ?? KEIN_FILTER, false);
  return [...je.values()].slice(0, MAX_KOMBINATIONEN);
}

/** Fehler stehen schon im Zwischenspeicher (Quelle { ok: false }); hier genügt, dass nichts wirft */
const still = (p: Promise<unknown>) => p.then(() => undefined, () => undefined);

let laeuft = false;
let erster = true;

export async function aufwaermen(): Promise<void> {
  if (laeuft) return;
  laeuft = true;
  const t0 = Date.now();
  try {
    // 1. Was jede Seite und jede Anmeldung braucht
    const [f, sek, infos] = await Promise.all([freigaben(), sektionen(), bibliothekenInfo(), still(daten.status()), still(bibliothekZahlen()), still(streamsJetzt()), still(wiedergabenProTag()), still(verlaufAlle(30)), still(spitzeGleichzeitig())]);
    if (f.data && sek.data) {
      const alle = sek.data.map((s) => s.id);
      const owner: Session = { plexId: f.data.adminId, name: "", libs: alle, filter: KEIN_FILTER, admin: true };
      // 2. Je Kombination die Daten der Seiten; die Abfragen selbst werden geteilt (je Bibliothek einmal)
      for (const s of kombinationen(f.data, alle)) {
        await Promise.all([
          still(daten.neuHinzugefuegt(s)),
          still(daten.regale(s)),
          still(daten.beliebt(s)),
          ...(infos ?? []).filter((b) => b.typ !== "artist").map((b) => still(daten.sammlungen(s, b.id))),
        ]);
      }
      // 3. Das Schwere zuletzt: ganze Listen für „ohne Doppelte“, Serien-Größen, Verwaltung, Server-Statistik
      await still(daten.bestand(owner));
      await Promise.all([still(verwaltung(owner)), still(verwaltungServer(owner)), still(daten.statistikDu(owner, 30, "server")), still(daten.statistikDu(owner, 365, "server"))]);
    }
    if (erster) console.info(`[warmup] done in ${Date.now() - t0} ms`);
    erster = false;
  } catch {
    console.error("[warmup] aborted");
  } finally {
    laeuft = false;
  }
}

/** Startet das Aufwärmen sofort und danach alle 2 Minuten; nie in der Testumgebung mit Testdaten, nie ohne Konfiguration */
export function starteAufwaermen(): void {
  if (fixtureMode()) return;
  try {
    if (config().FOYER_AUFWAERMEN === "aus") return;
  } catch {
    return;
  }
  void aufwaermen();
  setInterval(() => void aufwaermen(), TAKT_MS).unref();
}
