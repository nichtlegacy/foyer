import "server-only";
import { headers } from "next/headers";
import { stringify } from "yaml";
import { istAbschnitt, type Abschnitt, type AbschnittStand, type Ergebnis, type Werte } from "@/lib/einstellungen";
import type { BibliothekTyp } from "@/lib/bibliotheken";
import { titelSchluessel } from "@/lib/sammlungen";
import { adminErlaubt, ownerId, ownerIdFrisch } from "./admin-zugriff";
import { fehlerText } from "./cache";
import { einstellungenSchreibbar, fixtureMode, oeffentlicheUrlOk } from "./config";
import { fixtureSammlungen, fixtureSektionen, fixtureYamlBasis } from "./bibliotheken";
import { dienste } from "./dienste";
import { einstellungenZustand, pruefeAbschnitt, type Wirksam } from "./instanz";
import { SCHEMA_STAND, schreibeEinstellung } from "./nutzer";
import { bibliothekZahlen } from "./tautulli";
import { sammlungenVon, sektionen, sektionenFrisch } from "./plex";
import { RateLimit } from "./ratelimit";
import { getSession, type Session } from "./session";
import { sprache } from "./sprache";
import { VERSION } from "./version";

/**
 * Einstellungen der Weboberfläche, Serverseite (Plan: Vertrag zwischen Fundament und Oberfläche). Lesen: `einstellungenStand`
 * (aus dem Speicher, ohne Quellen) und `einstellungenDaten` (Admin-Seite, mit Plex). Schreiben: `speichereEinstellung` und
 * `setzeEinstellungZurueck`; die Server Actions in src/app/admin/einstellungen/actions.ts sind nur die dünne Hülle mit `refresh()`.
 */

/** Ein gemeinsames Limit für alle Einstellungsaktionen je Owner (30 je Minute) */
export const schreibLimit = new RateLimit(30, 0.5);

/** Stand aller Abschnitte, wie ihn die Oberfläche braucht (billig, kein Zugriff auf Plex) */
export function einstellungenStand(): { [A in Abschnitt]: AbschnittStand<A> } & { schreibbar: boolean } {
  const z = einstellungenZustand();
  const y = z.basis;
  const w = z.wirksam;
  const stand = <A extends Abschnitt>(a: A, wirksam: Werte[A], yaml: Werte[A]): AbschnittStand<A> => {
    const s = z.abschnitte[a];
    return { wirksam, yaml, quelle: s.aktiv ? "oberflaeche" : "yaml", rev: s.rev, ...(s.geaendert && { geaendert: s.geaendert }), ...(s.ungueltig && { ungueltig: true }) };
  };
  // Testdaten: die Bibliotheksliste kommt aus fixtures/daten.json, solange nichts gespeichert ist
  const bibliotheken = z.abschnitte.bibliotheken.aktiv ? w.bibliotheken : fixtureMode() ? fixtureYamlBasis() : y.bibliotheken;
  return {
    allgemein: stand("allgemein", { name: w.name, akzent: w.akzent ?? null }, { name: y.name, akzent: y.akzent ?? null }),
    zuletzt: stand("zuletzt", w.zuletzt, y.zuletzt),
    live: stand("live", w.live, y.live),
    hinweise: stand("hinweise", w.hinweise, y.hinweise),
    bibliotheken: stand("bibliotheken", bibliotheken, fixtureMode() ? fixtureYamlBasis() : y.bibliotheken),
    sammlungen: stand("sammlungen", w.sammlungen, y.sammlungen),
    schreibbar: einstellungenSchreibbar(),
  };
}

export interface EinstellungenDaten {
  /** Alle Bibliotheken des Servers (auch ausgeblendete) in Plex-Reihenfolge; `anzahl` null: Tautulli antwortet nicht */
  bibliotheken: { id: number; name: string; typ: BibliothekTyp; anzahl: number | null }[];
  /** Plex hat die Bibliotheken gerade geliefert; false: die Liste ist leer oder ein älterer Stand, die Bibliothekskarte bleibt gesperrt */
  plexOk: boolean;
  /** Eindeutige Sammlungstitel (Schreibweise egal) über alle Film- und Serienbibliotheken, alphabetisch, ohne Poster */
  sammlungen: { titel: string; bibliotheken: string[]; anzahl: number }[];
  anbindung: { plexWeb: string; seerr: boolean; kuma: boolean };
  /** Version von Foyer und Schema-Stand der Datenbank (nur für den Owner dieser Seite) */
  version: { foyer: string; schema: number };
  /** Die wirksame Konfiguration als YAML (nur Felder aus foyer.yaml, keine Zugänge) */
  yaml: string;
  /** Quellen, die nicht antworten */
  fehler: string[];
}

/** Die wirksame Konfiguration als foyer.yaml-Text. Nur Felder aus foyer.yaml; Zugänge stehen in der Umgebung und kommen nie hierher. */
export function yamlText(i: Wirksam, bibliotheken: Werte["bibliotheken"]): string {
  const hinweise = Object.fromEntries(Object.entries(i.hinweise).filter(([, t]) => t));
  return stringify(
    {
      name: i.name,
      akzent: i.akzent,
      hinweise: Object.keys(hinweise).length ? hinweise : undefined,
      sammlungen: { ausblenden: i.sammlungen.ausblenden, oben: i.sammlungen.oben.length ? i.sammlungen.oben : undefined },
      plexWebUrl: i.plexWebUrl,
      seerr: i.seerr,
      kuma: i.kuma,
      bibliotheken: bibliotheken.map((b) => ({
        name: b.name,
        kurz: b.kurz,
        text: b.text,
        bis: b.bis,
        qualitaet: b.qualitaet,
        standard: b.standard || undefined,
        karussell: b.karussell,
        zuletzt: b.zuletzt,
        merkmale: b.merkmale.length ? b.merkmale : undefined,
        ausblenden: b.ausblenden || undefined,
      })),
      zuletzt: i.zuletzt,
      live: i.live,
    },
    { lineWidth: 0 },
  );
}

/** Was die Admin-Seite zusätzlich zu `einstellungenStand` braucht. Nur für den Owner (nochmals geprüft, die Seite prüft ihn auch). */
export async function einstellungenDaten(session: Pick<Session, "plexId" | "admin">): Promise<EinstellungenDaten> {
  if (!adminErlaubt(session, await ownerId())) throw new Error("Kein Zugriff");
  const fehler = new Set<string>();
  let plexOk = true;
  let sek: { id: number; name: string; typ: BibliothekTyp; anzahl: number | null }[];
  let roh: { bibliothek: string; titel: string; anzahl: number }[];
  if (fixtureMode()) {
    sek = fixtureSektionen().map((b) => ({ id: b.id, name: b.name, typ: b.typ, anzahl: b.anzahl }));
    roh = sek.flatMap((b) => (b.typ === "artist" ? [] : (fixtureSammlungen()[b.id] ?? []).map((c) => ({ bibliothek: b.name, titel: c.titel, anzahl: c.anzahl }))));
  } else {
    // Frisch, damit die Karte nicht auf einem alten Stand speichert; antwortet Plex nicht, zeigt sie den letzten bekannten Stand und bleibt gesperrt
    const [frisch, z] = await Promise.all([sektionenFrisch(), bibliothekZahlen()]);
    const s = frisch.ok ? frisch : await sektionen();
    fehler.add(fehlerText(frisch) || fehlerText(s));
    plexOk = frisch.ok;
    if (!z.ok) fehler.add(fehlerText(z));
    const liste = s.data ?? [];
    sek = liste.map((b) => ({ id: b.id, name: b.name, typ: b.typ, anzahl: z.data?.[b.id]?.anzahl ?? null }));
    // Ungefilterter Stand der Sammlungen (derselbe Zwischenspeicher wie /sammlungen); Musik hat keine auf der Seite
    const je = await Promise.all(liste.filter((b) => b.typ !== "artist").map(async (b) => ({ b, q: await sammlungenVon(b) })));
    for (const { q } of je) if (!q.ok) fehler.add(fehlerText(q));
    roh = je.flatMap(({ b, q }) => (q.data ?? []).map((c) => ({ bibliothek: b.name, titel: c.titel, anzahl: c.anzahl })));
  }
  const nachTitel = new Map<string, { titel: string; bibliotheken: Set<string>; anzahl: number }>();
  for (const c of roh) {
    const e = nachTitel.get(titelSchluessel(c.titel)) ?? { titel: c.titel.trim(), bibliotheken: new Set<string>(), anzahl: 0 };
    e.bibliotheken.add(c.bibliothek);
    e.anzahl += c.anzahl;
    nachTitel.set(titelSchluessel(c.titel), e);
  }
  const { f } = sprache();
  const sammlungen = [...nachTitel.values()]
    .map((e) => ({ titel: e.titel, bibliotheken: [...e.bibliotheken], anzahl: e.anzahl }))
    .sort((a, b) => f.vergleich(a.titel, b.titel, { numeric: true, sensitivity: "base" }));
  const i = einstellungenZustand().wirksam;
  return {
    bibliotheken: sek,
    plexOk,
    sammlungen,
    anbindung: { plexWeb: i.plexWebUrl, seerr: dienste().seerr, kuma: dienste().kuma },
    version: { foyer: VERSION, schema: SCHEMA_STAND },
    yaml: yamlText(i, einstellungenStand().bibliotheken.wirksam),
    fehler: [...fehler].filter(Boolean),
  };
}

// --- Schreiben -------------------------------------------------------------------------------------------------------

/**
 * Passt der `Origin` der Anfrage zur öffentlichen Adresse? Zusätzlich zur Prüfung im Proxy (src/proxy.ts) und zu der von Next
 * (die eine Anfrage ganz ohne Origin durchlässt): ohne Header, mit `null` oder fremdem Origin nein. Ohne gültige FOYER_PUBLIC_URL nur
 * in der Testumgebung, dort gegen den Host der Anfrage.
 */
export function originErlaubt(origin: string | null, host: string | null): boolean {
  if (!origin || origin === "null") return false;
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return false;
  }
  const basis = process.env.FOYER_PUBLIC_URL;
  if (basis && oeffentlicheUrlOk(basis)) return o.origin === new URL(basis).origin;
  return fixtureMode() && !!host && o.host === host;
}

type Zugang = { ok: true; plexId: number } | { ok: false; grund: "gesperrt" | "limit" | "fehler" };

/**
 * Schreibkette vor jeder Einstellungsaktion: Sitzung, Owner-Nachweis aus frischem Stand (nie `notFound()`), Origin, Schalter,
 * gemeinsames Limit je Owner. Nichts davon verrät einer Person ohne Admin-Anspruch mehr als „gesperrt“.
 */
async function schreibzugang(): Promise<Zugang> {
  const session = await getSession();
  if (!session?.admin) return { ok: false, grund: "gesperrt" };
  const owner = await ownerIdFrisch();
  // Der Admin-Anspruch der Sitzung stimmt, der Nachweis fehlt (plex.tv nicht erreichbar, kein frischer Stand): abgelehnt, aber als vorübergehend erkennbar
  if (owner === null) return { ok: false, grund: "fehler" };
  if (!adminErlaubt(session, owner)) return { ok: false, grund: "gesperrt" };
  const h = await headers();
  if (!originErlaubt(h.get("origin"), h.get("host"))) return { ok: false, grund: "gesperrt" };
  if (!einstellungenSchreibbar()) return { ok: false, grund: "gesperrt" };
  if (!schreibLimit.erlaubt(String(session.plexId))) return { ok: false, grund: "limit" };
  return { ok: true, plexId: session.plexId };
}

/** Abschnitt und Revision kommen vom Client und sind ungeprüft */
const kopfOk = (abschnitt: unknown, rev: unknown): abschnitt is Abschnitt => istAbschnitt(abschnitt) && typeof rev === "number" && Number.isSafeInteger(rev) && rev >= 0;

/** Schreibt einen Abschnitt (`wert` null = zurücksetzen). Ruft nie `refresh()` auf, das tut die Aktion. */
async function schreibe(abschnitt: unknown, rev: unknown, wert: unknown, zuruecksetzen: boolean): Promise<Ergebnis> {
  const z = await schreibzugang();
  if (!z.ok) return { ok: false, grund: z.grund };
  if (!kopfOk(abschnitt, rev)) return { ok: false, grund: "ungueltig", felder: [istAbschnitt(abschnitt) ? "rev" : "abschnitt"] };
  try {
    let json: string | null = null;
    if (!zuruecksetzen) {
      const p = pruefeAbschnitt(abschnitt, wert);
      if (!p.ok) return { ok: false, grund: "ungueltig", felder: p.felder };
      // Die Liste entsteht aus den Bibliotheken in Plex: ohne frischen Stand von dort (Ausfall, offener Tab mit altem Stand) wird sie nicht
      // gespeichert. Zurücksetzen bleibt möglich, es ist der Ausweg aus einer ungültigen Liste und braucht Plex nicht.
      if (abschnitt === "bibliotheken" && !fixtureMode() && !(await sektionenFrisch()).ok) return { ok: false, grund: "quelle" };
      json = p.json;
    }
    const r = schreibeEinstellung(abschnitt, rev as number, json, z.plexId);
    if (!r.ok) return { ok: false, grund: r.grund };
    // Nur der Abschnittsname, nie ein Wert
    console.info(`[settings] ${abschnitt} ${zuruecksetzen ? "reset" : "changed"}`);
    return { ok: true, rev: r.rev };
  } catch {
    console.error(`[settings] ${abschnitt} could not be saved`);
    return { ok: false, grund: "fehler" };
  }
}

export const speichereEinstellung = (abschnitt: unknown, rev: unknown, wert: unknown): Promise<Ergebnis> => schreibe(abschnitt, rev, wert, false);
export const setzeEinstellungZurueck = (abschnitt: unknown, rev: unknown): Promise<Ergebnis> => schreibe(abschnitt, rev, null, true);
