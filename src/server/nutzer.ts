import "server-only";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { geraeteListe, istSchritt, sichererPfad } from "@/lib/onboarding";
import { fixtureMode } from "./config";
import type { Session } from "./session";

/**
 * Kleiner Speicher je Plex-ID (docs/onboarding.md → Storage): Anzeigename, Logins, Onboarding-Stand,
 * gewählte Geräte. Keine Tokens, keine E-Mail. Jede Funktion bekommt die Plex-ID aus der Sitzung, nie aus der Anfrage.
 */
export interface Stand {
  /** Letzte Ansicht, z. B. "geraet:apple-tv:3"; null = noch nicht begonnen */
  schritt: string | null;
  geraete: string[];
  fertig: boolean;
  uebersprungen: boolean;
}

/**
 * Schema-Migrationen, geordnet. Der Stand steht in `pragma user_version` (Anzahl der angewendeten Einträge). Eine künftige
 * Schemaänderung hängt einen Eintrag ans Ende an und ändert nie einen vorhandenen. Version 1 ist das Schema bis heute und
 * wird gegen vorhandene Dateien ohne Version (user_version 0) abgesichert: sie sind mal ohne, mal mit `abgemeldet_ab`.
 */
const MIGRATIONEN: ((d: DatabaseSync) => void)[] = [
  (d) => {
    d.exec(`create table if not exists nutzer (
      plex_id integer primary key,
      name text not null,
      erster_login text not null,
      letzter_login text not null,
      onboarding_schritt text,
      onboarding_fertig text,
      onboarding_uebersprungen text,
      geraete text not null default '[]',
      abgemeldet_ab integer
    )`);
    // Älteste Dateien: Spalte nachrüsten (Sitzungen, die vor diesem Zeitpunkt ausgestellt wurden, gelten nicht mehr)
    if (!(d.prepare("pragma table_info(nutzer)").all() as { name: string }[]).some((c) => c.name === "abgemeldet_ab")) d.exec("alter table nutzer add column abgemeldet_ab integer");
  },
  // Einstellungen der Weboberfläche: je Abschnitt eine Zeile. `wert` NULL = zurückgesetzt, die Zeile bleibt, damit `rev` weiterzählt.
  // Ältere Foyer-Versionen öffnen die Datei danach nicht mehr (kein Downgrade ohne Backup).
  (d) => {
    d.exec(`create table if not exists einstellungen (
      abschnitt text primary key,
      wert text,
      rev integer not null,
      geaendert text not null,
      von integer not null
    )`);
  },
];

/** Schema-Stand dieses Codes (Anzahl der Migrationen); die Datenbank trägt ihn nach dem Start in `pragma user_version`. */
export const SCHEMA_STAND = MIGRATIONEN.length;

/**
 * Sind zwei Dateien bytegleich? Blockweise gelesen, damit auch eine große Datenbank nicht zweimal im Speicher liegt. Eine Datei, die sich
 * nicht lesen lässt (etwa eine alte Sicherung mit fremden Rechten nach einer Wiederherstellung des Volumes), gilt als ungleich: sie darf
 * weder die neue Sicherung ersetzen noch den Start verhindern.
 */
function gleicheDatei(a: string, b: string): boolean {
  let fa: number | undefined;
  let fb: number | undefined;
  try {
    if (statSync(a).size !== statSync(b).size) return false;
    fa = openSync(a, "r");
    fb = openSync(b, "r");
    const pa = Buffer.alloc(64 * 1024);
    const pb = Buffer.alloc(64 * 1024);
    for (;;) {
      const na = readSync(fa, pa, 0, pa.length, null);
      const nb = readSync(fb, pb, 0, pb.length, null);
      if (na !== nb || !pa.subarray(0, na).equals(pb.subarray(0, nb))) return false;
      if (na === 0) return true;
    }
  } catch {
    return false;
  } finally {
    // Jede für sich schließen: scheitert das bei der einen, bleibt die andere nicht offen, und der Vergleich bricht den Start nicht ab
    for (const fd of [fa, fb]) {
      try {
        if (fd !== undefined) closeSync(fd);
      } catch {
        // nichts zu tun: das Ergebnis des Vergleichs steht schon fest
      }
    }
  }
}

/** Die Sicherung vor einer Migration ist gescheitert; die Datenbank wurde nicht verändert. */
export class SicherungError extends Error {}

/**
 * Sichert eine vorhandene Datenbank mit Daten vor der Migration: konsistente Kopie `<Datei>.schema-<alterStand>.bak` im selben
 * Ordner (`VACUUM INTO` enthält auch den WAL-Inhalt und ergibt für denselben Inhalt dieselben Bytes). Eine neue, leere Datei braucht
 * nichts. Eine vorhandene Sicherung desselben Stands bleibt unberührt: Gibt es schon eine inhaltsgleiche (Neustart nach gescheiterter
 * Migration), passiert nichts; hat sich der Inhalt seither geändert (Sicherung zurückgespielt, mit der alten Version weitergearbeitet,
 * erneut aktualisiert), entsteht eine weitere Kopie `<Datei>.schema-<alterStand>.<Zeit>.bak`. Erst unter Temp-Namen geschrieben und
 * auf die Platte gezwungen, damit nie eine halbe Datei als Sicherung gilt. Wirft SicherungError.
 */
export function sichereVorMigration(d: DatabaseSync, pfad: string): void {
  const stand = (d.prepare("pragma user_version").get() as { user_version: number }).user_version;
  if (stand >= MIGRATIONEN.length) return;
  if (!d.prepare("select 1 from sqlite_master where type = 'table' and name = 'nutzer'").get()) return;
  const ordner = dirname(pfad);
  const basis = `${basename(pfad)}.schema-${stand}`;
  let ziel = join(ordner, `${basis}.bak`);
  const temp = `${ziel}.${process.pid}.tmp`;
  try {
    rmSync(temp, { force: true });
    // Leer und mit den Rechten der Datenbank anlegen (VACUUM INTO füllt eine leere Datei): die Kopie ist nie breiter lesbar als das Original
    closeSync(openSync(temp, "wx", statSync(pfad).mode & 0o777));
    d.prepare("vacuum into ?").run(temp);
    // Hat ein anderer Prozess zwischen der Prüfung oben und der Kopie migriert, enthält sie schon den neuen Stand: verwerfen, nie unter dem alten Namen ablegen
    const kopie = new DatabaseSync(temp, { readOnly: true });
    let kopiert: number;
    try {
      kopiert = (kopie.prepare("pragma user_version").get() as { user_version: number }).user_version;
    } finally {
      kopie.close();
    }
    if (kopiert !== stand) {
      rmSync(temp, { force: true });
      return;
    }
    // Derselbe Inhalt ist schon gesichert: keine zweite Kopie (sonst wüchse der Ordner bei jedem Neustart nach einer gescheiterten Migration).
    // Verglichen wird der Inhalt, nicht das Änderungsdatum: Änderungen, die nur im WAL stehen, ändern das Datum der Datei nicht.
    const gesichert = readdirSync(ordner)
      .filter((n) => n.startsWith(`${basis}.`) && n.endsWith(".bak"))
      .some((n) => gleicheDatei(join(ordner, n), temp));
    if (gesichert) {
      rmSync(temp, { force: true });
      return;
    }
    if (existsSync(ziel)) ziel = join(ordner, `${basis}.${new Date().toISOString().replace(/[-:.]/g, "")}.bak`);
    // VACUUM INTO schreibt ohne fsync: erst auf die Platte, dann umbenennen, sonst könnte nach einem Stromausfall die Datenbank migriert und die Sicherung leer sein
    const fd = openSync(temp, "r+");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temp, ziel);
    try {
      const o = openSync(ordner, "r");
      try {
        fsyncSync(o);
      } finally {
        closeSync(o);
      }
    } catch {
      // Den Ordner kann nicht jedes Dateisystem auf die Platte zwingen; die Datei selbst ist es schon
    }
  } catch (e) {
    try {
      rmSync(temp, { force: true });
    } catch {
      // Aufräumen ist nur Nebensache, der eigentliche Fehler zählt
    }
    throw new SicherungError("Backup before the database migration failed", { cause: e });
  }
  console.info(`[sqlite] Backed up the database before migrating it from schema ${stand} to ${MIGRATIONEN.length}: ${basename(ziel)}`);
}

/** Wendet die fehlenden Migrationen in einer Transaktion an; eine Datei aus einer neueren Foyer-Version wird nicht angefasst. */
export function migriere(d: DatabaseSync): void {
  d.exec("begin immediate");
  try {
    const stand = (d.prepare("pragma user_version").get() as { user_version: number }).user_version;
    if (stand > MIGRATIONEN.length) throw new Error(`Datenbank gehört zu einer neueren Foyer-Version (Schema ${stand}, bekannt ${MIGRATIONEN.length})`);
    MIGRATIONEN.slice(stand).forEach((m) => m(d));
    // Kein Platzhalter möglich: die Zahl stammt aus der Liste, nicht aus einer Eingabe
    d.exec(`pragma user_version = ${MIGRATIONEN.length}`);
    d.exec("commit");
  } catch (e) {
    d.exec("rollback");
    throw e;
  }
}

let offen: { pfad: string; db: DatabaseSync } | null = null;

// turbopackIgnore: der Pfad ist Laufzeit-Konfiguration, kein Projektinhalt für das Standalone-Image
// Testdaten (FOYER_DATA=fixtures, dort ist jede Sitzung Admin) schreiben ohne ausdrücklichen Pfad in eine eigene Datei, nie in die der echten Instanz
export const dbPfad = () => resolve(/*turbopackIgnore: true*/ process.env.FOYER_DB_PATH || (fixtureMode() ? "./data/guide-fixtures.db" : "./data/guide.db"));

function db(): DatabaseSync {
  const pfad = dbPfad();
  if (offen?.pfad === pfad) return offen.db;
  schliesseNutzerDb();
  mkdirSync(dirname(pfad), { recursive: true });
  const d = new DatabaseSync(pfad);
  // Erst die Wartezeit, dann der Journal-Modus: Seiten, Aktionen und Startprüfung öffnen die Datei je eigenem Bündel, das Umschalten auf WAL braucht kurz die Sperre
  d.exec("pragma busy_timeout = 3000; pragma journal_mode = wal;");
  try {
    sichereVorMigration(d, pfad);
    migriere(d);
  } catch (e) {
    d.close();
    throw e;
  }
  offen = { pfad, db: d };
  return d;
}

/** Schließt die Datei (Tests, die den Ordner danach löschen). */
export function schliesseNutzerDb() {
  offen?.db.close();
  offen = null;
}

/** Prüft beim Start den SQLite-Schreibzugriff, ohne Nutzerdaten zu ändern. */
export function pruefeNutzerDb(): void {
  db().exec("update nutzer set abgemeldet_ab = abgemeldet_ab where 0");
}

const jetzt = () => new Date().toISOString();

interface Zeile {
  onboarding_schritt: string | null;
  onboarding_fertig: string | null;
  onboarding_uebersprungen: string | null;
  geraete: string;
}

function zuStand(z: Zeile): Stand {
  let geraete: string[] = [];
  try {
    geraete = geraeteListe(JSON.parse(z.geraete));
  } catch {
    // beschädigte Zeile: wie „nichts gewählt“ behandeln
  }
  return {
    schritt: istSchritt(z.onboarding_schritt) ? z.onboarding_schritt : null,
    geraete,
    fertig: !!z.onboarding_fertig,
    uebersprungen: !!z.onboarding_uebersprungen,
  };
}

export function onboardingStand(plexId: number): Stand | null {
  const z = db().prepare("select onboarding_schritt, onboarding_fertig, onboarding_uebersprungen, geraete from nutzer where plex_id = ?").get(plexId) as Zeile | undefined;
  return z ? zuStand(z) : null;
}

export interface Bekannt {
  /** Name beim letzten Login */
  name: string;
  /** ISO-Zeiten */
  ersterLogin: string;
  letzterLogin: string;
  stand: Stand;
}

/** Alle Personen, die sich je angemeldet haben (nur für die Verwaltung, lesend). */
export function alleBekannten(): Map<number, Bekannt> {
  const zeilen = db().prepare("select plex_id, name, erster_login, letzter_login, onboarding_schritt, onboarding_fertig, onboarding_uebersprungen, geraete from nutzer").all() as unknown as (Zeile & { plex_id: number; name: string; erster_login: string; letzter_login: string })[];
  return new Map(zeilen.map((z) => [z.plex_id, { name: z.name, ersterLogin: z.erster_login, letzterLogin: z.letzter_login, stand: zuStand(z) }]));
}

/** Legt die Person beim ersten Login an, sonst Name und letzten Login auffrischen. Gibt den Stand zurück. */
export function merkeLogin(session: Pick<Session, "plexId" | "name">): Stand {
  const t = jetzt();
  db()
    .prepare(
      `insert into nutzer (plex_id, name, erster_login, letzter_login) values (?, ?, ?, ?)
       on conflict(plex_id) do update set name = excluded.name, letzter_login = excluded.letzter_login`,
    )
    .run(session.plexId, session.name, t, t);
  return onboardingStand(session.plexId)!;
}

/** Speichert die aktuelle Ansicht und, wenn angegeben, die gewählten Geräte. Unbekannte Werte werden verworfen. */
export function speichereSchritt(plexId: number, schritt: string, geraete?: string[]): void {
  if (!istSchritt(schritt)) return;
  if (geraete) {
    db().prepare("update nutzer set onboarding_schritt = ?, geraete = ? where plex_id = ?").run(schritt, JSON.stringify(geraeteListe(geraete)), plexId);
  } else {
    db().prepare("update nutzer set onboarding_schritt = ? where plex_id = ?").run(schritt, plexId);
  }
}

export function onboardingFertig(plexId: number): void {
  db().prepare("update nutzer set onboarding_fertig = ?, onboarding_schritt = 'fertig' where plex_id = ?").run(jetzt(), plexId);
}

export function onboardingUeberspringen(plexId: number): void {
  db().prepare("update nutzer set onboarding_uebersprungen = ? where plex_id = ?").run(jetzt(), plexId);
}

/** Setzt zurück („Einrichtung wiederholen“). Die gewählten Geräte bleiben als Vorauswahl. */
export function onboardingNeu(plexId: number): void {
  db().prepare("update nutzer set onboarding_schritt = null, onboarding_fertig = null, onboarding_uebersprungen = null where plex_id = ?").run(plexId);
}

/** Ob die Person ins Onboarding geleitet wird: weder abgeschlossen noch übersprungen (unbekannte Personen: ja). */
export function brauchtOnboarding(plexId: number): boolean {
  const s = onboardingStand(plexId);
  return !s || (!s.fertig && !s.uebersprungen);
}

/**
 * Für den Login: nach erfolgreicher Anmeldung aufrufen, liefert das Ziel der Weiterleitung.
 * Merkt den Login (legt die Person beim ersten Mal an), dann `/willkommen`, solange das Onboarding offen ist,
 * sonst `next` (nur Pfade im Guide) oder `/`.
 */
export function zielNachLogin(session: Pick<Session, "plexId" | "name">, next?: string | null): string {
  merkeLogin(session);
  return brauchtOnboarding(session.plexId) ? "/willkommen" : (sichererPfad(next) ?? "/");
}

/**
 * „Auf allen Geräten abmelden“: jede Sitzung dieser Person, die bis jetzt ausgestellt wurde, gilt nicht mehr
 * (Unix-Sekunden, verglichen mit der Ausstellungszeit im Cookie). Eine danach ausgestellte Sitzung gilt wieder.
 */
export function ueberallAbmelden(plexId: number, name: string, jetztS = Math.floor(Date.now() / 1000)): void {
  // UPSERT: auch ohne Zeile (Datenbank neu, Login ohne gespeicherten Stand) muss der Widerruf greifen
  const t = jetzt();
  db()
    .prepare(
      `insert into nutzer (plex_id, name, erster_login, letzter_login, abgemeldet_ab) values (?, ?, ?, ?, ?)
       on conflict(plex_id) do update set abgemeldet_ab = excluded.abgemeldet_ab`,
    )
    .run(plexId, name, t, t, jetztS);
}

/** Zeitpunkt aus `ueberallAbmelden` (Unix-Sekunden), sonst null */
export function abgemeldetAb(plexId: number): number | null {
  const z = db().prepare("select abgemeldet_ab from nutzer where plex_id = ?").get(plexId) as { abgemeldet_ab: number | null } | undefined;
  return z?.abgemeldet_ab ?? null;
}

// --- Einstellungen der Weboberfläche (Abschnitte: src/lib/einstellungen.ts, Überlagerung: instanz.ts) -----------------------------

export interface EinstellungsZeile {
  abschnitt: string;
  /** JSON; null: zurückgesetzt */
  wert: string | null;
  rev: number;
  /** ISO */
  geaendert: string;
  /** Plex-ID des Owners, der gespeichert hat */
  von: number;
}

const summenAbfrage = new WeakMap<DatabaseSync, [StatementSync, StatementSync]>();

/**
 * Billige Prüfsumme über alle Revisionen (jede Änderung erhöht eine, also wächst die Summe), mit dem Pfad der Datei, damit eine
 * andere Datei nie dieselbe Summe ergibt. Dazu `data_version` von SQLite: der Wert ändert sich, sobald eine andere Verbindung etwas
 * schreibt, also auch, wenn jemand eine Zeile von Hand ändert und die Revision stehen lässt (eine beschädigte Zeile wirkt so sofort). Fehlt die Datei, gibt es nichts Gespeichertes: null, und sie wird nicht angelegt
 * (Build, Tests). Eine vorhandene, aber nicht lesbare Datei wirft (wie die Sitzungsprüfung).
 */
export function einstellungenSumme(): string | null {
  const pfad = dbPfad();
  if (offen?.pfad !== pfad && !existsSync(pfad)) return null;
  const d = db();
  let q = summenAbfrage.get(d);
  if (!q) summenAbfrage.set(d, (q = [d.prepare("select coalesce(sum(rev), 0) as s, count(*) as n from einstellungen"), d.prepare("pragma data_version")]));
  // Erst die Version, dann die Summe: eine Änderung dazwischen fällt beim nächsten Aufruf an der Version auf
  const v = (q[1].get() as { data_version: number }).data_version;
  const r = q[0].get() as { s: number; n: number };
  return `${pfad}|${r.s}:${r.n}:${v}`;
}

export function einstellungenZeilen(): EinstellungsZeile[] {
  return db().prepare("select abschnitt, wert, rev, geaendert, von from einstellungen").all() as unknown as EinstellungsZeile[];
}

/**
 * Schreibt einen Abschnitt (`wert` null = zurücksetzen) nur, wenn `rev` dem gespeicherten Stand entspricht (0 = noch nie gespeichert),
 * Vergleich und Schreiben in einer Transaktion. `rev` zählt auch beim Zurücksetzen weiter. Zurücksetzen ohne gespeicherte Zeile ist
 * ein Nichtstun.
 */
export function schreibeEinstellung(abschnitt: string, rev: number, wert: string | null, von: number): { ok: true; rev: number } | { ok: false; grund: "konflikt" } {
  const d = db();
  d.exec("begin immediate");
  try {
    const z = d.prepare("select rev from einstellungen where abschnitt = ?").get(abschnitt) as { rev: number } | undefined;
    const aktuell = z?.rev ?? 0;
    if (aktuell !== rev) {
      d.exec("rollback");
      return { ok: false, grund: "konflikt" };
    }
    if (wert === null && !z) {
      d.exec("rollback");
      return { ok: true, rev: 0 };
    }
    d.prepare(
      `insert into einstellungen (abschnitt, wert, rev, geaendert, von) values (?, ?, ?, ?, ?)
       on conflict(abschnitt) do update set wert = excluded.wert, rev = excluded.rev, geaendert = excluded.geaendert, von = excluded.von`,
    ).run(abschnitt, wert, aktuell + 1, jetzt(), von);
    d.exec("commit");
    return { ok: true, rev: aktuell + 1 };
  } catch (e) {
    try {
      d.exec("rollback");
    } catch {
      // schon beendet
    }
    throw e;
  }
}
