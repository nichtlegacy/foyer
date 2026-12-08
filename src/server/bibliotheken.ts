import "server-only";
import { fuehreZusammen, sichtbareVon, zugangVon, type BibliothekInfo, type BibliothekYaml, type Sektion, type Zugang } from "@/lib/bibliotheken";
import { fixtureMode } from "./config";
import fixtures from "./fixtures/daten.json";
import type { Quelle } from "@/lib/typen";
import type { Roh } from "@/lib/sammlungen";
import { einstellungenZustand, instanz, parseInstanz } from "./instanz";
import { sektionen, sektionenFrisch } from "./plex";
import type { Session } from "./session";

/**
 * Zentrale Quelle für alles, was die Website über Bibliotheken weiß: Plex (`/library/sections`, gecacht wie die übrigen
 * Plex-Daten) zusammengeführt mit `bibliotheken` aus foyer.yaml (src/lib/bibliotheken.ts). Liefert nur Metadaten; sichtbar ist
 * weiterhin nur, was in `session.libs` steht (`sichtbare`). Keine festen Plex-IDs im Code.
 *
 * FOYER_DATA=fixtures: Bibliotheken und Angaben stammen aus fixtures/daten.json (`bibliothekenYaml` wird wie foyer.yaml geprüft).
 */
const fx = fixtures as unknown as { bibliotheken: Sektion[]; bibliothekenYaml: unknown[] };

const gemeldet = new Set<string>();
/** Einträge ohne passende Plex-Bibliothek: einmal je Fall melden, nur mit Position, nie mit Namen */
function meldeUnbekannte(unbekannt: number[]) {
  const text = unbekannt.map((i) => `bibliotheken.${i}`).join(", ");
  if (!unbekannt.length || gemeldet.has(text)) return;
  gemeldet.add(text);
  console.warn(`[foyer.yaml] no matching Plex library, ignored: ${text}`);
}

/**
 * Wie `bibliothekenInfo`, nur mit gegebenen Quellen (testbar). `gesperrt`: die gespeicherte Bibliotheksliste ist ungültig, dann gelten
 * alle Bibliotheken als ausgeblendet (fail closed, instanz.ts).
 */
export function bauInfos(sek: readonly Sektion[], yaml: readonly BibliothekYaml[], gesperrt = false): BibliothekInfo[] {
  const { liste, unbekannt } = fuehreZusammen(sek, yaml);
  meldeUnbekannte(unbekannt);
  return gesperrt ? liste.map((b) => ({ ...b, ausblenden: true })) : liste;
}

/**
 * Testdaten: die Angaben aus fixtures/daten.json, solange die Weboberfläche `bibliotheken` nicht überschreibt; eine gespeicherte Liste
 * gilt auch hier. Kein Zwischenspeicher, damit eine Änderung sofort wirkt (die Prüfung der Testdaten ist billig).
 */
export const fixtureYamlBasis = (): BibliothekYaml[] => parseInstanz(JSON.stringify({ bibliotheken: fx.bibliothekenYaml })).bibliotheken;
const fixtureYaml = (): BibliothekYaml[] => (einstellungenZustand().abschnitte.bibliotheken.aktiv ? instanz().bibliotheken : fixtureYamlBasis());

/** Die Bibliotheken der Testdaten (Plex-Reihenfolge) mit Anzahl, für die Einstellungsseite */
export const fixtureSektionen = (): (Sektion & { anzahl: number })[] => (fixtures as unknown as { bibliotheken: (Sektion & { anzahl: number })[] }).bibliotheken;
/** Die Sammlungen der Testdaten je Bibliotheks-ID */
export const fixtureSammlungen = (): Record<string, Roh[]> => (fixtures as unknown as { sammlungenRoh: Record<string, Roh[]> }).sammlungenRoh;

/**
 * Alle Bibliotheken des Servers mit den Angaben aus foyer.yaml, mit Stand und Fehler wie jede Quelle (Plex-Daten 1 h gecacht).
 * `frisch`: nur ein höchstens 30 s alter Stand aus Plex, sonst ohne Daten (`sektionenFrisch`).
 */
export async function bibliothekenQuelle(frisch = false): Promise<Quelle<BibliothekInfo[]>> {
  const gesperrt = !!instanz().gesperrt?.bibliotheken;
  if (fixtureMode()) return { ok: true, data: bauInfos(fx.bibliotheken, fixtureYaml(), gesperrt), stand: new Date().toISOString() };
  const s = await (frisch ? sektionenFrisch() : sektionen());
  return s.ok ? { ok: true, data: bauInfos(s.data, instanz().bibliotheken, gesperrt), stand: s.stand } : { ...s, data: s.data && bauInfos(s.data, instanz().bibliotheken, gesperrt) };
}

/** Wie `bibliothekenQuelle`, nur die Liste; null, wenn Plex nicht erreichbar ist und kein Stand vorliegt */
export async function bibliothekenInfo(frisch = false): Promise<BibliothekInfo[] | null> {
  return (await bibliothekenQuelle(frisch)).data ?? null;
}

/** Die Bibliotheken, die die Website der Person zeigen darf (freigegeben und nicht ausgeblendet). Ohne Plex-Daten: keine. */
export async function sichtbare(session: Pick<Session, "libs">, frisch = false): Promise<BibliothekInfo[]> {
  return sichtbareVon((await bibliothekenInfo(frisch)) ?? [], session.libs);
}

/** Merkmale, Standard und Namen der eigenen Bibliotheken für Suche und MDX; undefined: ausgeloggt */
export async function zugang(session: Pick<Session, "libs"> | null): Promise<Zugang | undefined> {
  return session ? zugangVon((await bibliothekenInfo()) ?? [], session.libs) : undefined;
}
