import { DatabaseSync } from "node:sqlite";
import type { z } from "zod";

/**
 * Hilfen für die eingefrorenen Stände (siehe CONTRIBUTING.md → Compatibility): Textdump einer SQLite-Datei und der umgekehrte Weg.
 * Der Dump ist SQL mit `pragma user_version` vorweg, dann Schema und je Tabelle eine Zeile pro Eintrag, sortiert nach rowid, damit ein
 * neu erzeugter Stand im Diff lesbar bleibt.
 */
export function dumpe(d: DatabaseSync, kopf: string): string {
  const version = (d.prepare("pragma user_version").get() as { user_version: number }).user_version;
  const objekte = d.prepare("select type, name, sql from sqlite_master where sql is not null and name not like 'sqlite_%' order by type = 'table' desc, rowid").all() as { type: string; name: string; sql: string }[];
  const teile = [kopf, `pragma user_version = ${version};`, ...objekte.map((o) => `${o.sql};`)];
  for (const t of objekte.filter((o) => o.type === "table")) {
    const spalten = (d.prepare(`pragma table_info("${t.name}")`).all() as { name: string }[]).map((c) => c.name);
    // quote() liefert jeden Wert als SQL-Literal (Text, Zahl, NULL)
    const zeilen = d.prepare(`select ${spalten.map((c) => `quote("${c}") as "${c}"`).join(", ")} from "${t.name}" order by rowid`).all() as Record<string, string>[];
    for (const z of zeilen) teile.push(`insert into "${t.name}" (${spalten.map((c) => `"${c}"`).join(", ")}) values (${spalten.map((c) => z[c]).join(", ")});`);
  }
  return `${teile.join("\n")}\n`;
}

/** Legt aus einem Dump eine neue Datei an (der Pfad darf noch nicht existieren) */
export function ladeDump(pfad: string, sql: string): void {
  const d = new DatabaseSync(pfad);
  try {
    d.exec(sql);
  } finally {
    d.close();
  }
}

// --- Vollständigkeit des eingefrorenen foyer.yaml ------------------------------------------------------------------------------

/** Der Teil einer zod-4-Definition, den die Pfadsuche braucht (`schema.def`, ohne die zod-Typen im Detail nachzubauen) */
interface Knoten {
  def: { type: string; shape?: Record<string, Knoten>; innerType?: Knoten; in?: Knoten; element?: Knoten; entries?: Record<string, string> };
}

/** Schält `optional`, `default`, `nullable` und `transform` (ein `pipe`) ab, bis die eigentliche Form übrig bleibt */
function kern(k: Knoten): Knoten {
  const { type, innerType, in: eingang } = k.def;
  if (innerType && (type === "optional" || type === "default" || type === "nullable")) return kern(innerType);
  if (eingang && type === "pipe") return kern(eingang);
  return k;
}

const istObjekt = (w: unknown): w is Record<string, unknown> => !!w && typeof w === "object" && !Array.isArray(w);

/** Alle Pfade unterhalb von `k` (Blätter: Zahl, Text, Wahrheitswert, Aufzählung, Union, Map). Listeneinträge heißen `pfad[]`. */
function blaetter(k: Knoten, pfad: string): string[] {
  const { type, shape, element } = kern(k).def;
  if (type === "object" && shape) return Object.entries(shape).flatMap(([name, kind]) => blaetter(kind, pfad ? `${pfad}.${name}` : name));
  if (type === "array" && element) return blaetter(element, `${pfad}[]`);
  return [pfad];
}

/**
 * Pfade des zod-Schemas, die `daten` (das geparste foyer.yaml, roh) nicht setzt. Der Pfad kommt aus dem Schema, nicht aus einer
 * Liste: ein neuer Schlüssel im Schema fällt hier sofort auf. Listen brauchen mindestens einen Eintrag, der alle Schlüssel setzt
 * (gemeldet wird der Eintrag mit den wenigsten fehlenden); eine Map (`seerr.ordner`) mindestens einen Eintrag, ihre Schlüssel sind Eingaben.
 */
export const fehlendeSchluessel = (schema: z.ZodType, daten: unknown, pfad = ""): string[] => suche(schema as unknown as Knoten, daten, pfad);

function suche(schema: Knoten, daten: unknown, pfad: string): string[] {
  const { type, shape, element } = kern(schema).def;
  if (type === "object" && shape) {
    if (!istObjekt(daten)) return blaetter(schema, pfad);
    return Object.entries(shape).flatMap(([name, kind]) => suche(kind, daten[name], pfad ? `${pfad}.${name}` : name));
  }
  if (type === "array" && element) {
    const eintraege = Array.isArray(daten) ? daten : [];
    if (eintraege.length === 0) return blaetter(schema, pfad);
    return eintraege.map((e) => suche(element, e, `${pfad}[]`)).reduce((a, b) => (b.length < a.length ? b : a));
  }
  if (type === "record") return istObjekt(daten) && Object.keys(daten).length > 0 ? [] : [pfad];
  return daten === undefined || daten === null ? [pfad] : [];
}

/**
 * Schlüssel mit fester Wertemenge (zod-Aufzählungen, z. B. `merkmale`, `zuletzt.modus`): jeder erlaubte Wert muss in mindestens einer
 * der Quellen (Schema, Daten, Pfad-Präfix) vorkommen, sonst fände der Upgrade-Test die Umbenennung eines Werts nie. Gemeldet wird
 * `pfad=wert`. Die Quellen zusammen dürfen die Menge decken (foyer.yaml und die gespeicherten Abschnitte ergänzen sich).
 */
export function fehlendeWerte(quellen: [schema: z.ZodType, daten: unknown, praefix: string][]): string[] {
  const erlaubt = new Map<string, string[]>();
  const gesehen = new Map<string, Set<unknown>>();
  const gehe = (k: Knoten, daten: unknown, pfad: string): void => {
    const { type, shape, element, entries } = kern(k).def;
    if (type === "enum" && entries) {
      erlaubt.set(pfad, Object.values(entries));
      if (daten !== undefined) gesehen.set(pfad, (gesehen.get(pfad) ?? new Set()).add(daten));
    } else if (type === "object" && shape) {
      for (const [name, kind] of Object.entries(shape)) gehe(kind, istObjekt(daten) ? daten[name] : undefined, pfad ? `${pfad}.${name}` : name);
    } else if (type === "array" && element) {
      const eintraege = Array.isArray(daten) ? daten : [];
      if (eintraege.length === 0) gehe(element, undefined, `${pfad}[]`);
      for (const e of eintraege) gehe(element, e, `${pfad}[]`);
    }
  };
  for (const [schema, daten, praefix] of quellen) gehe(schema as unknown as Knoten, daten, praefix);
  return [...erlaubt].flatMap(([pfad, werte]) => werte.filter((w) => !gesehen.get(pfad)?.has(w)).map((w) => `${pfad}=${w}`));
}
