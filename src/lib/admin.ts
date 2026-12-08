import { geraet } from "@/content/geraete";
import type { Format, Sprache, Texte } from "@/i18n";
import type { Marke } from "./typen";

/**
 * Reine Logik der Verwaltung (/admin, nur lesend): Onboarding-Stand in Worte fassen, Wiedergaben je Person
 * auswerten. Alles hier ist schon für den Browser bestimmt: keine Tokens, keine E-Mail, keine fremden URLs.
 */

export type OnboardingArt = "nie" | "fertig" | "uebersprungen" | "schritt" | "offen";

export interface OnboardingStatus {
  art: OnboardingArt;
  /** Kurztext für die Tabelle, bei "schritt" die aktuelle Ansicht */
  text: string;
}

/** Gespeicherter Stand je Person (Form von `Stand` in src/server/nutzer.ts) */
export interface StandLese {
  schritt: string | null;
  geraete: string[];
  fertig: boolean;
  uebersprungen: boolean;
}

/** Name der Ansicht zu einem gespeicherten Schlüssel ("geraet:apple-tv:3" → "Apple TV, Schritt 3") */
export function schrittText(key: string, sp: Sprache): string {
  const { t, locale } = sp;
  const g = /^geraet:([a-z0-9-]+):(\d+)$/.exec(key);
  if (g) return t.admin.schritt(geraet(g[1], locale)?.titel ?? g[1], g[2]);
  const p = /^privatsphaere:(\d+)$/.exec(key);
  if (p) return t.admin.schritt(t.onboarding.stufen.privatsphaere, p[1]);
  const st = t.onboarding.stufen;
  const fest: Record<string, string> = { willkommen: st.willkommen, geraete: st.geraete, bibliotheken: st.bibliotheken, sammlungen: st.sammlungen, wuensche: st.wuensche, guide: st.guide, fertig: st.fertig };
  return fest[key] ?? key;
}

/** Stand der Einrichtung: nie angemeldet (keine Zeile), fertig, übersprungen, mittendrin (Schritt gespeichert) oder offen. */
export function onboardingStatus(stand: StandLese | null, sp: Sprache): OnboardingStatus {
  const s = sp.t.admin.onboardingStatus;
  if (!stand) return { art: "nie", text: s.nie };
  if (stand.fertig) return { art: "fertig", text: s.fertig };
  if (stand.uebersprungen) return { art: "uebersprungen", text: s.uebersprungen };
  if (stand.schritt) return { art: "schritt", text: schrittText(stand.schritt, sp) };
  return { art: "offen", text: s.offen };
}

/** Anzeigename ohne E-Mail-Adresse: enthält der Name ein „@“, bleibt nur die Nummer. */
export const sichererName = (name: string | null | undefined, id: number, t: Texte): string => {
  const n = (name ?? "").trim();
  return n && !n.includes("@") ? n : t.admin.nutzerName(id);
};

/**
 * Anzeigename und Benutzername aus Tautulli. Tautulli setzt `friendly_name` auf den Benutzernamen, solange niemand ihn ändert;
 * `title` ist der Name aus dem Plex-Konto (oft leer). Reihenfolge: eigener Name in Tautulli, Plex-Name, Benutzername, Name im Guide.
 * Der Benutzername steht nur daneben, wenn er anders ist. Nie leer, nie mit E-Mail.
 */
export function namen(p: { friendly?: string; titel?: string; benutzer?: string; guide?: string }, id: number, t: Texte): { name: string; benutzername: string | null } {
  const ok = (v?: string) => (v && !v.includes("@") ? v.trim() : "");
  const benutzer = ok(p.benutzer);
  const eigen = ok(p.friendly) !== benutzer ? ok(p.friendly) : "";
  const name = sichererName(eigen || ok(p.titel) || benutzer || ok(p.guide), id, t);
  return { name, benutzername: benutzer && benutzer.toLowerCase() !== name.toLowerCase() ? benutzer : null };
}

// --- Aktivität -------------------------------------------------------------------

/** Eine Wiedergabe aus dem Tautulli-Verlauf (alle Personen) */
export interface Abspielung {
  userId: number;
  /** Unix-Sekunden */
  start: number;
  plattform: string;
  /** Tautulli: "direct play", "copy" (Direct Stream) oder "transcode" */
  entscheidung: string;
  /** Gesehene Sekunden ohne Pausen */
  dauer?: number;
}

export interface Aktivitaet {
  plays: number;
  /** Meistgenutzt zuerst */
  plattformen: { name: string; plays: number }[];
  /** Anteile in Prozent, ganze Zahlen; Direct Stream ist der Rest (Container umgepackt, nichts umgerechnet) */
  direktPlay: number;
  direktStream: number;
  umwandlung: number;
  /** Gesehene Zeit in Sekunden */
  sekunden: number;
}

/** Tautulli nennt die Plattform, nicht das Gerät; die gängigen bekommen den Namen, den Nutzer kennen (Wörterbuch admin.plattformen). */
export const plattformName = (p: string, t: Texte): string => t.admin.plattformen[p.trim().toLowerCase()] ?? (p.trim() || t.admin.unbekannt);

const prozent = (teil: number, ganz: number) => (ganz ? Math.round((teil / ganz) * 100) : 0);

/** Wiedergaben der letzten `tage` Tage je Person; ältere und unbekannte Entscheidungen (leer) zählen bei Direct Play nicht mit. */
export function aktivitaetNachPerson(rows: Abspielung[], jetztSek: number, sp: Sprache, tage = 30): Map<number, Aktivitaet> {
  const seit = jetztSek - tage * 86400;
  const je = new Map<number, Abspielung[]>();
  for (const r of rows) if (r.start >= seit) je.set(r.userId, [...(je.get(r.userId) ?? []), r]);
  const out = new Map<number, Aktivitaet>();
  for (const [id, rs] of je) {
    const n = rs.length;
    const direkt = rs.filter((r) => r.entscheidung === "direct play").length;
    const umw = rs.filter((r) => r.entscheidung === "transcode").length;
    const kopie = rs.filter((r) => r.entscheidung === "copy").length;
    out.set(id, {
      plays: n,
      plattformen: zaehle(rs.map((r) => plattformName(r.plattform, sp.t)), sp.f),
      direktPlay: prozent(direkt, n),
      direktStream: prozent(kopie, n),
      umwandlung: prozent(umw, n),
      sekunden: rs.reduce((a, r) => a + (r.dauer ?? 0), 0),
    });
  }
  return out;
}

/** Häufigkeit je Name, häufigste zuerst (bei Gleichstand alphabetisch) */
export function zaehle(namen: string[], f: Format): { name: string; plays: number }[] {
  const m = new Map<string, number>();
  for (const n of namen) m.set(n, (m.get(n) ?? 0) + 1);
  return [...m].map(([name, plays]) => ({ name, plays })).sort((a, b) => b.plays - a.plays || f.vergleich(a.name, b.name));
}

/** Wiedergaben je Kalendertag in `tz`, die letzten `tage` Tage bis heute, ältester zuerst */
/** Freigaben einer Person: hat sie alle Standard-Bibliotheken, steht dafür ein Eintrag (`standard`), der Rest einzeln. Ohne Standard-Bibliotheken: alles einzeln. */
export function teileFreigaben<T extends { id: number }>(libs: readonly T[], standard: readonly number[]): { standard: T[]; rest: T[] } {
  const hat = standard.length > 0 && standard.every((id) => libs.some((l) => l.id === id));
  return hat ? { standard: libs.filter((l) => standard.includes(l.id)), rest: libs.filter((l) => !standard.includes(l.id)) } : { standard: [], rest: [...libs] };
}

export function proTag(starts: number[], jetztMs: number, tz: string, tage = 30): number[] {
  const tag = (t: number) => Date.parse(new Date(t).toLocaleDateString("sv-SE", { timeZone: tz }));
  const heute = tag(jetztMs);
  const out = Array<number>(tage).fill(0);
  for (const s of starts) {
    const i = tage - 1 - Math.round((heute - tag(s * 1000)) / 86400_000);
    if (i >= 0 && i < tage) out[i]++;
  }
  return out;
}

/** Dauer kurz: „45 min“, „12 h“, ab 1000 Stunden mit Tausenderpunkt */
export function dauerText(sek: number, t: Texte): string {
  if (sek < 3600) return t.format.kurzMinuten(Math.round(sek / 60));
  return t.format.kurzStunden(Math.round(sek / 3600));
}

/** „heute“, „gestern“, „vor 5 Tagen“, ab 60 Tagen „vor 3 Monaten“ (Kalendertage in `tz`); null: „nie“ */
export function relativ(ms: number | null, jetzt: number, sp: Sprache): string {
  const { t, zeitzone: tz } = sp;
  const r = t.admin.relativ;
  if (ms === null) return r.nie;
  const tag = (t: number) => Date.parse(new Date(t).toLocaleDateString("sv-SE", { timeZone: tz }));
  const d = Math.max(0, Math.round((tag(jetzt) - tag(ms)) / 86400_000));
  if (d === 0) return r.heute;
  if (d === 1) return r.gestern;
  return d < 60 ? r.vorTagen(d) : r.vorMonaten(Math.round(d / 30));
}

// --- Datenvertrag der Seite ------------------------------------------------------

/** Was eine Person zuletzt gesehen hat und womit */
export interface Zuletzt {
  /** Unix-Sekunden */
  zeit: number;
  /** Film oder Serie */
  titel: string;
  /** Bei Folgen: „S1 · F9 · Angel“ */
  folge: string | null;
  /** ratingKey für das Poster (Film oder Serie), über /img/<key>/poster */
  poster: number | null;
  /** Plattform in Worten (plattformName) */
  geraet: string;
  /** Gerätename aus Plex, z. B. „iPhone“ */
  player: string;
  marke: Marke;
}

export interface AdminPerson {
  id: number;
  /** Anzeigename, nie leer */
  name: string;
  /** Plex-Benutzername, nur wenn er sich vom Anzeigenamen unterscheidet */
  benutzername: string | null;
  /** Tautulli kennt ein echtes Profilbild; es kommt über /img/avatar/<id> (nur für den Admin) */
  avatar: boolean;
  /** Freigegebene Bibliotheken in der Reihenfolge des Servers; "alle": alle Bibliotheken des Servers */
  bibliotheken: { id: number; name: string }[] | "alle";
  /** ISO-Zeit, null: nie angemeldet */
  ersterLogin: string | null;
  letzterLogin: string | null;
  onboarding: OnboardingStatus;
  /** Titel der gewählten Geräte (Onboarding) */
  geraete: string[];
  /** Nur mit Tautulli: sonst null */
  aktivitaet: Aktivitaet | null;
  /** Unix-Sekunden, null: nie gesehen */
  zuletztGesehen: number | null;
  /** Letzte Wiedergabe, null: keine bekannt */
  zuletzt: Zuletzt | null;
  /** Alle Wiedergaben seit Beginn der Aufzeichnung (Tautulli), null: unbekannt */
  gesamt: { plays: number; sekunden: number } | null;
}

export interface AdminBibliothek {
  id: number;
  name: string;
  typ: "movie" | "show" | "artist";
  anzahl: number;
  /** Folgen (Serien) oder Titel (Musik) */
  folgen: number | null;
  neu7: number;
  neu30: number | null;
}

export interface AdminDienst {
  id: string;
  name: string;
  aktuell: "up" | "down" | "unbekannt";
  /** Verfügbarkeit in 30 Tagen, Prozent; null: keine Messung */
  pct30: number | null;
}

export interface AdminDaten {
  personen: AdminPerson[];
  /** Geräte (nach Marke) aller Wiedergaben der letzten 30 Tage, mit gesehener Zeit in Sekunden */
  plattformen: { name: string; marke: Marke; plays: number; sekunden: number }[];
  wiedergaben30: number | null;
  /** Wiedergaben je Tag der letzten 30 Tage, ältester zuerst; null: unbekannt */
  proTag30: number[] | null;
  /** Gesehene Zeit aller Personen in 30 Tagen, Sekunden; null: unbekannt */
  sekunden30: number | null;
  bibliotheken: AdminBibliothek[];
  /** Plex-IDs der Standard-Bibliotheken (`standard` in foyer.yaml), die jede Person bekommt */
  standard: number[];
  /** Aktuelle Streams, null: unbekannt */
  streams: number | null;
  dienste: AdminDienst[];
  /** Quellen, die gerade nicht antworteten (ohne URLs): die Seite sagt es, statt Nullen zu zeigen */
  ausfaelle: string[];
  /** ISO-Zeit der Erhebung */
  stand: string;
}
