import "server-only";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { parseDocument } from "yaml";
import { z } from "zod";
import { ABSCHNITTE, istAbschnitt, MAX_WERT_BYTES, type Abschnitt } from "@/lib/einstellungen";
import { MERKMALE } from "@/lib/bibliotheken";
import { ZULETZT_MODI } from "@/lib/zuletzt";
import { STANDARDNAME } from "@/lib/marke";
import { httpUrl } from "./http-url";
import { einstellungenSumme, einstellungenZeilen, type EinstellungsZeile } from "./nutzer";

/**
 * Alles Sichtbare einer Instanz aus `foyer.yaml` (Pfad `FOYER_CONFIG`, Standard `./foyer.yaml`; fehlt die Datei, gelten die
 * Standards), darüber die in der Weboberfläche gespeicherten Abschnitte (Überlagerung, siehe unten). Zugänge und interne
 * Endpunkte bleiben in der Umgebung (config.ts). Vertrag: docs/configuration.md.
 * Fehlermeldungen nennen nur Pfade im Schema (z. B. `bibliotheken.0.bis`), nie Werte.
 * Texte werden nur als Text gerendert, nie als HTML oder Markdown.
 */

const MAX_BYTES = 256 * 1024;

const text = (max: number) => z.string().trim().min(1).max(max);
const strikt = z.strictObject;

/** Feste Orte für Betreiber-Hinweise (`hinweise:` in foyer.yaml); gezeigt von `src/components/betreiber-hinweis.tsx` */
export const HINWEIS_ORTE = ["start", "bibliothek", "wuensche", "hilfe"] as const;
export type HinweisOrt = (typeof HINWEIS_ORTE)[number];

const bibliothek = strikt({
  /** Plex-Titel der Bibliothek, darüber werden Einträge zugeordnet */
  name: text(100),
  kurz: text(200).optional(),
  text: text(2000).optional(),
  /** Höchste Auflösung (Zeilen) */
  bis: z.union([z.literal(1080), z.literal(2160)]).optional(),
  qualitaet: text(100).optional(),
  /** Bekommt jede Person */
  standard: z.boolean().default(false),
  /** Ohne Angabe: alle Film- und Serienbibliotheken */
  karussell: z.boolean().optional(),
  /** Ohne Angabe: alle Film- und Serienbibliotheken, unabhängig vom Karussell */
  zuletzt: z.boolean().optional(),
  merkmale: z.array(z.enum(MERKMALE)).default([]),
  ausblenden: z.boolean().default(false),
});

const dienst = strikt({
  id: z.union([z.number().int().nonnegative(), text(40)]).transform(String),
  name: text(60),
  beschreibung: text(120).optional(),
  url: httpUrl.optional(),
  zeichen: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
});

/** Akzentfarbe als #rrggbb (nur diese Form, damit nie etwas anderes in CSS landet) */
const hexFarbe = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((h) => h.toLowerCase());

/**
 * Die Abschnitte, die auch die Weboberfläche speichert (src/lib/einstellungen.ts): dieselben Bausteine wie `foyer.yaml`,
 * damit beide Wege dasselbe prüfen. `allgemein` fasst `name` und `akzent` zusammen (in der YAML stehen beide oben).
 */
export const allgemeinSchema = strikt({
  name: text(60).optional(),
  /** `null`: ausdrücklich kein Akzent (Plex-Gelb aus globals.css), auch wenn foyer.yaml einen setzt */
  akzent: hexFarbe.nullable().optional(),
});

/** Feste Orte für Betreiber-Hinweise */
export const hinweiseSchema = strikt(Object.fromEntries(HINWEIS_ORTE.map((o) => [o, text(1000).optional()])) as Record<HinweisOrt, z.ZodOptional<z.ZodString>>);

export const bibliothekenSchema = z.array(bibliothek).superRefine((liste, ctx) => {
  const gesehen = new Set<string>();
  liste.forEach((b, index) => {
    if (gesehen.has(b.name)) ctx.addIssue({ code: "custom", path: [index, "name"], message: "muss eindeutig sein" });
    gesehen.add(b.name);
  });
});

export const zuletztSchema = strikt({
  /** `bibliotheken`: je Bibliothek eine Reihe mit ihrem Titel; `gemischt`: eine Reihe „Filme“ und eine „Serien“ ohne Doppelte */
  modus: z.enum(ZULETZT_MODI).default("bibliotheken"),
});

export const liveSchema = strikt({
  /** Aus: keine Karte „Gerade läuft“, kein Abruf bei Tautulli, keine Live-Freigabe im Bild-Proxy */
  anzeigen: z.boolean().default(true),
  /** Standard: „Gerade läuft“ zeigt nur Titel, die die Person selbst sehen darf. Wirkt nur mit `anzeigen`. */
  alleStreams: z.boolean().default(false),
});

export const sammlungenSchema = strikt({
  /** Sammlungen, die nirgends erscheinen sollen (z. B. technische Sammlungen von Kometa): exakte Titel, Groß-/Kleinschreibung egal */
  ausblenden: z.array(text(200)).max(500).default([]),
  /** Sammlungen, die auf /sammlungen und im Onboarding vorn stehen, in dieser Reihenfolge (Titel wie bei `ausblenden`); ausgeblendet schlägt angepinnt */
  oben: z.array(text(200)).max(100).default([]),
});

export const schema = strikt({
  name: text(60).default(STANDARDNAME),
  /** Ohne Angabe das Plex-Gelb aus globals.css */
  akzent: hexFarbe.optional(),
  /** Kurze Texte des Betreibers an festen Orten, nur Text; Absätze durch Leerzeilen */
  hinweise: hinweiseSchema.default({}),
  sammlungen: sammlungenSchema.default({ ausblenden: [], oben: [] }),
  plexWebUrl: httpUrl.default("https://app.plex.tv"),
  seerr: strikt({
    url: httpUrl.optional(),
    /** Zielordner in Seerr → Titel der Plex-Bibliothek */
    ordner: z.record(z.string().min(1), text(100)).default({}),
    /** Für Anfragen ohne Zielordner (Seerr nimmt dann seinen Standard): Titel der Plex-Bibliothek je Art. Ohne Eintrag wird so ein Wunsch nicht gezeigt. */
    standard: strikt({ filme: text(100).optional(), serien: text(100).optional() }).default({}),
  }).default({ ordner: {}, standard: {} }),
  kuma: strikt({
    statusseite: httpUrl.optional(),
    dienste: z.array(dienst).default([]),
  }).default({ dienste: [] }),
  bibliotheken: bibliothekenSchema.default([]),
  zuletzt: zuletztSchema.default({ modus: "bibliotheken" }),
  live: liveSchema.default({ anzeigen: true, alleStreams: false }),
}).superRefine((i, ctx) => {
  const gesehen = new Set<string>();
  i.kuma.dienste.forEach((d, index) => {
    if (gesehen.has(d.id)) ctx.addIssue({ code: "custom", path: ["kuma", "dienste", index, "id"], message: "muss eindeutig sein" });
    gesehen.add(d.id);
  });
});

export type Instanz = z.output<typeof schema>;
export type Bibliothek = Instanz["bibliotheken"][number];
export type KumaDienst = Instanz["kuma"]["dienste"][number];

export class InstanzError extends Error {}

/** Schema-Pfad ohne Werte; Schlüssel von `seerr.ordner` sind Eingaben (Ordnerpfade) und werden abgeschnitten. */
function pfadText(pfad: readonly PropertyKey[]): string {
  const p = pfad.map(String);
  return (p[0] === "seerr" && p[1] === "ordner" ? p.slice(0, 2) : p).join(".") || "(root)";
}

/** Parst und prüft den Inhalt von foyer.yaml. Wirft InstanzError mit Pfaden, nie mit Werten. */
export function parseInstanz(quelle: string): Instanz {
  const doc = parseDocument(quelle, { uniqueKeys: true });
  if (doc.errors.length) {
    const zeile = doc.errors[0].linePos?.[0].line;
    throw new InstanzError(`foyer.yaml is not valid YAML${zeile ? ` (line ${zeile})` : ""}`);
  }
  let daten: unknown;
  try {
    daten = doc.toJS({ maxAliasCount: 20 });
  } catch {
    throw new InstanzError("foyer.yaml is not valid YAML");
  }
  const r = schema.safeParse(daten ?? {});
  if (!r.success) {
    const stellen = [...new Set(r.error.issues.map((i) => pfadText(i.path)))];
    throw new InstanzError(`foyer.yaml invalid: ${stellen.join(", ")}`);
  }
  return r.data;
}

/** Liest die Datei; fehlt sie, gelten die Standards. Andere Lesefehler und zu große Dateien sind Fehler. */
export function ladeInstanz(pfad: string = process.env.FOYER_CONFIG || "./foyer.yaml"): Instanz {
  let inhalt: string;
  try {
    const voll = resolve(/*turbopackIgnore: true*/ pfad);
    if (statSync(voll).size > MAX_BYTES) throw new InstanzError("foyer.yaml is too large");
    inhalt = readFileSync(voll, "utf8");
  } catch (e) {
    if (e instanceof InstanzError) throw e;
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return parseInstanz("");
    throw new InstanzError("foyer.yaml is not readable");
  }
  return parseInstanz(inhalt);
}

// --- Überlagerung durch die Weboberfläche ------------------------------------------------------------------------------

/** Die Konfiguration, die gilt. `gesperrt`: eine gespeicherte Zeile ist ungültig, dann gilt fail closed (alles ausgeblendet). */
export type Wirksam = Instanz & { gesperrt?: { bibliotheken: boolean; sammlungen: boolean } };

type AbschnittWert = { [A in Abschnitt]: z.output<(typeof ABSCHNITT_SCHEMA)[A]> };
const ABSCHNITT_SCHEMA = { allgemein: allgemeinSchema, zuletzt: zuletztSchema, live: liveSchema, hinweise: hinweiseSchema, bibliotheken: bibliothekenSchema, sammlungen: sammlungenSchema } as const;

export interface AbschnittZustand {
  /** 0 = nie gespeichert; zählt auch nach dem Zurücksetzen weiter */
  rev: number;
  geaendert?: string;
  /** Es gibt eine gespeicherte (nicht zurückgesetzte) Zeile */
  aktiv: boolean;
  /** Die gespeicherte Zeile ist ungültig */
  ungueltig: boolean;
}

export interface Zustand {
  /** Nur foyer.yaml (bzw. die Standards) */
  basis: Instanz;
  wirksam: Wirksam;
  abschnitte: Record<Abschnitt, AbschnittZustand>;
  /** Die gültigen gespeicherten Abschnitte, die über `basis` gelegt wurden */
  werte: Partial<AbschnittWert>;
}

/** `basis` mit den Abschnitten überlagert, noch ungeprüft (die Prüfung ist `schema`) */
function zusammen(basis: Instanz, werte: Partial<AbschnittWert>): Record<string, unknown> {
  const m: Record<string, unknown> = { ...basis };
  const a = werte.allgemein;
  if (a) {
    if (a.name !== undefined) m.name = a.name;
    if (a.akzent !== undefined) m.akzent = a.akzent ?? undefined;
  }
  for (const k of ["zuletzt", "live", "hinweise", "bibliotheken", "sammlungen"] as const) if (werte[k] !== undefined) m[k] = werte[k];
  return m;
}

const stellen = (pfade: (readonly PropertyKey[])[]) => [...new Set(pfade.map(pfadText))];

/** Ein gespeicherter Wert (JSON) gegen das Schema seines Abschnitts; zu große oder kaputte Zeilen gelten als ungültig */
function leseAbschnitt<A extends Abschnitt>(a: A, wert: string): AbschnittWert[A] | undefined {
  if (Buffer.byteLength(wert) > MAX_WERT_BYTES) return undefined;
  try {
    const r = ABSCHNITT_SCHEMA[a].safeParse(JSON.parse(wert));
    return r.success ? (r.data as AbschnittWert[A]) : undefined;
  } catch {
    return undefined;
  }
}

const gemeldet = new Set<string>();
/** Einmal je Abschnitt und Revision, nur der Abschnittsname */
function meldeUngueltig(a: Abschnitt, rev: number) {
  const key = `${a}:${rev}`;
  if (gemeldet.has(key)) return;
  gemeldet.add(key);
  const folge = a === "bibliotheken" ? "all libraries are hidden" : a === "sammlungen" ? "all collections are hidden" : a === "live" ? "the now-playing display is off" : "foyer.yaml applies";
  console.error(`[settings] Stored section "${a}" is invalid, ${folge}. Reset it in the settings page.`);
}

/** Baut den Zustand aus foyer.yaml und den gespeicherten Zeilen. Fail closed: siehe docs/security-design.md. */
function berechne(basis: Instanz, zeilen: readonly EinstellungsZeile[]): Zustand {
  const abschnitte = Object.fromEntries(ABSCHNITTE.map((a) => [a, { rev: 0, aktiv: false, ungueltig: false } satisfies AbschnittZustand])) as Record<Abschnitt, AbschnittZustand>;
  const werte: Partial<AbschnittWert> = {};
  for (const z of zeilen) {
    if (!istAbschnitt(z.abschnitt)) continue; // Zeile einer künftigen Version: ignorieren
    const s = abschnitte[z.abschnitt];
    s.rev = z.rev;
    s.geaendert = z.geaendert;
    if (z.wert === null) continue;
    s.aktiv = true;
    const w = leseAbschnitt(z.abschnitt, z.wert);
    if (w === undefined) s.ungueltig = true;
    else (werte as Record<string, unknown>)[z.abschnitt] = w;
  }
  // Volle Prüfung der zusammengeführten Konfiguration. Sie kann bei gültigen Abschnitten nicht scheitern; tut sie es doch,
  // gelten alle Überschreibungen als ungültig (statt eine halb geprüfte Konfiguration zu benutzen).
  let m = schema.safeParse(zusammen(basis, werte));
  if (!m.success) {
    for (const a of Object.keys(werte) as Abschnitt[]) abschnitte[a].ungueltig = true;
    for (const a of Object.keys(werte)) delete (werte as Record<string, unknown>)[a];
    m = schema.safeParse(basis);
  }
  for (const a of ABSCHNITTE) if (abschnitte[a].ungueltig) meldeUngueltig(a, abschnitte[a].rev);
  const gesperrt = { bibliotheken: abschnitte.bibliotheken.ungueltig, sammlungen: abschnitte.sammlungen.ungueltig };
  // Fail closed auch für „Gerade läuft“: eine ungültige gespeicherte Zeile schaltet die Anzeige aus, foyer.yaml gilt dafür nicht
  const live = abschnitte.live.ungueltig ? { anzeigen: false, alleStreams: false } : (m.success ? m.data : basis).live;
  return { basis, wirksam: { ...(m.success ? m.data : basis), live, ...((gesperrt.bibliotheken || gesperrt.sammlungen) && { gesperrt }) }, abschnitte, werte };
}

/**
 * Prüft den Vorschlag für einen Abschnitt: Schema des Abschnitts (dieselben Bausteine wie foyer.yaml), dann die zusammengeführte
 * Konfiguration mit dem vollen Schema. Leere Textfelder gelten als nicht gesetzt. Gibt den Wert in der Form zurück, in der er
 * gespeichert wird. Fehler nennen nur Pfade (`bibliotheken.0.bis`), nie Werte.
 */
export function pruefeAbschnitt<A extends Abschnitt>(a: A, eingabe: unknown): { ok: true; wert: AbschnittWert[A]; json: string } | { ok: false; felder: string[] } {
  const zu = (json: string) => Buffer.byteLength(json) > MAX_WERT_BYTES;
  let roh: string;
  try {
    roh = JSON.stringify(eingabe) ?? "";
  } catch {
    return { ok: false, felder: [a] };
  }
  if (zu(roh)) return { ok: false, felder: [a] };
  const r = ABSCHNITT_SCHEMA[a].safeParse(ohneLeere(eingabe));
  if (!r.success) return { ok: false, felder: stellen(r.error.issues.map((i) => [a, ...i.path])) };
  const wert = r.data as AbschnittWert[A];
  const z = einstellungenZustand();
  const m = schema.safeParse(zusammen(z.basis, { ...z.werte, [a]: wert }));
  if (!m.success) return { ok: false, felder: stellen(m.error.issues.map((i) => i.path)) };
  const json = JSON.stringify(wert);
  return zu(json) ? { ok: false, felder: [a] } : { ok: true, wert, json };
}

/** Entfernt Textfelder, die nach dem Kürzen leer sind (Objekte, auch in Listen); Listen aus Texten bleiben unberührt */
function ohneLeere(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ohneLeere);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => !(typeof x === "string" && x.trim() === "")).map(([k, x]) => [k, ohneLeere(x)]));
  }
  return v;
}

/**
 * Je Aufruf wird nur die Revisionssumme aus der Datenbank gelesen (ein vorbereitetes Statement); geparst und geprüft wird erst, wenn
 * sie sich ändert. Weil Next.js Seiten, Route-Handler und instrumentation.ts getrennt bündelt (wie bei cache.ts), hat jedes Bündel
 * seinen eigenen Stand, aber die Datenbank ist die gemeinsame Wahrheit: eine Änderung wirkt so für jede neue Serveranfrage, auch über
 * Bündel- und Prozessgrenzen.
 */
let basis: Instanz | undefined;
let stand: { summe: string | null; roh: string; zustand: Zustand } | undefined;

/** Wirft, wenn foyer.yaml ungültig oder die Datenbank vorhanden, aber nicht lesbar ist (die Anfrage scheitert, statt Ausgeblendetes zu zeigen). */
export function einstellungenZustand(): Zustand {
  const yaml = (basis ??= ladeInstanz());
  const summe = einstellungenSumme();
  if (stand && stand.summe === summe) return stand.zustand;
  // ohne Datei (Build, Tests, noch nie gespeichert) gibt es keine Überschreibungen
  const zeilen = summe === null ? [] : einstellungenZeilen();
  const roh = JSON.stringify(zeilen);
  // Die Summe ändert sich auch, wenn eine andere Verbindung etwas anderes schreibt (Anmeldung, Onboarding): bei gleichen Zeilen bleibt der Stand
  const zustand = stand && stand.roh === roh ? stand.zustand : berechne(yaml, zeilen);
  stand = { summe, roh, zustand };
  return zustand;
}

/** Die Konfiguration einer Instanz: foyer.yaml, darüber die in der Weboberfläche gespeicherten Abschnitte. Einzige Lesestelle. */
export const instanz = (): Wirksam => einstellungenZustand().wirksam;

/** Nur für Tests */
export const _resetInstanz = () => {
  basis = undefined;
  stand = undefined;
  gemeldet.clear();
};
