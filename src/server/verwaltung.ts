import "server-only";
import { aktivitaetNachPerson, namen, onboardingStatus, plattformName, proTag, type AdminBibliothek, type AdminDaten, type AdminPerson, type Aktivitaet, type StandLese, type Zuletzt } from "@/lib/admin";
import type { Sprache } from "@/i18n";
import { geraet } from "@/content/geraete";
import { marke } from "./geraete";
import { sprache } from "./sprache";
import type { Marke } from "@/lib/typen";
import { fehlerText } from "./cache";
import { fixtureMode } from "./config";
import { bibliothekenInfo, sichtbare } from "./bibliotheken";
import * as daten from "./daten";
import { alleBekannten } from "./nutzer";
import { freigaben, neu30, sektionen } from "./plex";
import type { Session } from "./session";
import { sichtbareTitel } from "./sichtbarkeit";
import { personen, streamsJetzt, verlaufAlle, type AbspielungMehr, type TautulliPerson } from "./tautulli";
import fixtures from "./fixtures/admin.json";
import basis from "./fixtures/daten.json";

/**
 * Daten der Verwaltung (/admin), nur lesend. Aufruf nur nach `verlangeAdmin()`. Jede Quelle kann einzeln ausfallen:
 * dann steht sie in `ausfaelle`, die Seite sagt es, und die Zahlen daraus fehlen statt Nullen zu zeigen.
 * Nichts davon trägt Tokens, E-Mail-Adressen oder fremde URLs.
 */
const TAGE = 86400_000;
const vor = (tage: number | null | undefined) => (tage == null ? null : new Date(Date.now() - tage * TAGE).toISOString());
const geraeteTitel = (slugs: string[], sp: Sprache) => slugs.map((s) => geraet(s, sp.locale)?.titel ?? s);

/** Wiedergaben und Zeit je Gerätemarke (Icon und Name wie in der Statistik), meistgenutzt zuerst */
export function plattformSumme(rows: { plattform: string; produkt?: string; player?: string; dauer?: number | null }[], sp: Sprache): AdminDaten["plattformen"] {
  const je = new Map<Marke, { plays: number; sekunden: number }>();
  for (const r of rows) {
    const m = marke(r.produkt ?? "", r.plattform, r.player ?? "");
    const e = je.get(m) ?? { plays: 0, sekunden: 0 };
    e.plays++;
    e.sekunden += r.dauer ?? 0;
    je.set(m, e);
  }
  return [...je].map(([m, e]) => ({ name: sp.t.marken[m], marke: m, ...e })).sort((a, b) => b.plays - a.plays || sp.f.vergleich(a.name, b.name));
}

// --- Nutzer: letzte Wiedergabe ------------------------------------------------------

const folgeText = (staffel: number | null, folge: number | null, sp: Sprache, titel = "") => [staffel != null ? sp.t.admin.staffelKurz(staffel) : "", folge != null ? sp.t.admin.folgeKurz(folge) : "", titel].filter(Boolean).join(" · ") || null;

type Was = Pick<AbspielungMehr, "start" | "typ" | "titel" | "serie" | "staffel" | "folge" | "key" | "serieKey" | "plattform" | "produkt" | "player">;

/** Aus dem Verlauf: Serie und Folge getrennt, Poster der Serie */
function zuletztAus(r: Was, sp: Sprache): Zuletzt {
  const folge = r.typ === "episode";
  return {
    zeit: r.start,
    titel: (folge ? r.serie : r.titel) || r.titel || sp.t.admin.unbekannt,
    folge: folge ? folgeText(r.staffel, r.folge, sp, r.titel) : null,
    poster: folge ? r.serieKey : r.typ === "movie" ? r.key : null,
    geraet: plattformName(r.plattform, sp.t),
    player: r.player,
    marke: marke(r.produkt, r.plattform, r.player),
  };
}

/** Aus der Personentabelle, wenn die letzte Wiedergabe älter ist als der Verlauf: Titel bei Folgen als „Serie - Folge“ */
function zuletztAusTabelle(t: TautulliPerson, sp: Sprache): Zuletzt | null {
  const l = t.letzte;
  if (!l || !t.zuletztGesehen) return null;
  const folge = l.typ === "episode";
  return { zeit: t.zuletztGesehen, titel: l.titel, folge: folge ? folgeText(l.staffel, l.folge, sp) : null, poster: folge || l.typ === "movie" ? l.key : null, geraet: plattformName(l.plattform, sp.t), player: l.player, marke: marke("", l.plattform, l.player) };
}

// --- Testdaten (FOYER_DATA=fixtures) -----------------------------------------------

interface FixturePerson {
  id: number;
  /** Benutzername; `titel` ist der Name im Plex-Konto */
  name: string;
  titel?: string;
  sekunden30: number;
  gesamtPlays?: number;
  gesamtSekunden?: number;
  zuletzt?: Pick<AbspielungMehr, "typ" | "titel" | "serie" | "staffel" | "folge" | "plattform" | "produkt" | "player">;
  avatar: boolean;
  bibliotheken: number[] | null;
  plays30: number;
  plattformen: [string, number][];
  direktPlay: number;
  umwandlung: number;
  zuletztVorTagen: number | null;
  stand: StandLese | null;
  ersterLoginVorTagen?: number;
  letzterLoginVorTagen?: number;
}

async function ausFixtures(session: Session): Promise<AdminDaten> {
  const sp = sprache();
  const fx = fixtures as unknown as { personen: FixturePerson[]; neu30: Record<string, number>; streams: number };
  const libNamen = new Map(basis.bibliotheken.map((b) => [b.id, b.name]));
  const reihe = (ids: number[]) => basis.bibliotheken.filter((b) => ids.includes(b.id)).map((b) => ({ id: b.id, name: libNamen.get(b.id)! }));
  const [bib, st, infos] = await Promise.all([daten.bibliotheken(session, true), daten.status(), bibliothekenInfo()]);
  const jetzt = Date.now();
  const list: AdminPerson[] = fx.personen.map((p) => {
    const aktivitaet: Aktivitaet | null = {
      plays: p.plays30,
      plattformen: p.plattformen.map(([name, plays]) => ({ name, plays })),
      direktPlay: p.direktPlay,
      direktStream: p.plays30 ? Math.max(0, 100 - p.direktPlay - p.umwandlung) : 0,
      umwandlung: p.umwandlung,
      sekunden: p.sekunden30,
    };
    const zeit = p.zuletztVorTagen == null ? null : Math.floor((jetzt - p.zuletztVorTagen * TAGE) / 1000);
    return {
      id: p.id,
      ...namen({ friendly: p.name, titel: p.titel, benutzer: p.name }, p.id, sp.t),
      avatar: false, // der Avatar-Proxy liefert in der Testumgebung nichts: Initialen
      bibliotheken: p.bibliotheken === null ? "alle" : reihe(p.bibliotheken),
      ersterLogin: vor(p.ersterLoginVorTagen),
      letzterLogin: vor(p.letzterLoginVorTagen),
      onboarding: onboardingStatus(p.stand, sp),
      geraete: geraeteTitel(p.stand?.geraete ?? [], sp),
      aktivitaet,
      zuletztGesehen: zeit,
      zuletzt: zeit !== null && p.zuletzt ? zuletztAus({ ...p.zuletzt, start: zeit, key: null, serieKey: null }, sp) : null,
      gesamt: p.gesamtPlays === undefined ? null : { plays: p.gesamtPlays, sekunden: p.gesamtSekunden ?? 0 },
    };
  });
  const plattformen = plattformSumme(list.flatMap((p) => p.aktivitaet!.plattformen.flatMap((x) => Array.from({ length: x.plays }, () => ({ plattform: x.name, produkt: x.name })))), sp);
  return {
    personen: list,
    plattformen,
    wiedergaben30: list.reduce((a, p) => a + p.aktivitaet!.plays, 0),
    proTag30: basis.wiedergaben.gesamt,
    sekunden30: list.reduce((a, p) => a + p.aktivitaet!.sekunden, 0),
    bibliotheken: (bib.data ?? []).map((b) => ({ ...b, neu30: fx.neu30[b.id] ?? null })),
    standard: standardIds(infos),
    streams: fx.streams,
    dienste: (st.data?.dienste ?? []).map((d) => ({ id: d.id, name: d.name, aktuell: d.aktuell, pct30: d.fenster?.["30d"].pct ?? null })),
    ausfaelle: [],
    stand: new Date().toISOString(),
  };
}

/** Die Plex-IDs der Standard-Bibliotheken aus foyer.yaml; ohne Plex-Daten keine */
const standardIds = (infos: readonly { id: number; standard: boolean }[] | null): number[] => (infos ?? []).filter((b) => b.standard).map((b) => b.id);

// --- Echte Daten -----------------------------------------------------------------

export async function verwaltung(session: Session): Promise<AdminDaten> {
  if (fixtureMode()) return ausFixtures(session);

  const sp = sprache();
  const q = sp.t.admin.quellen;
  const [f, sek, tabelle, verlauf, aktiv, bib, n30, st, sicht, infos] = await Promise.all([freigaben(), sektionen(), personen(), verlaufAlle(30), streamsJetzt(), daten.bibliotheken(session, true), neu30(), daten.status(), sichtbare(session), bibliothekenInfo()]);
  const ausfaelle: string[] = [];
  if (!tabelle.ok) ausfaelle.push(q.eintrag(q.namenUndBesuche, fehlerText(tabelle)));
  if (!verlauf.ok) ausfaelle.push(q.eintrag(q.wiedergaben, fehlerText(verlauf)));
  if (!aktiv.ok) ausfaelle.push(q.eintrag(q.aktuelleStreams, fehlerText(aktiv)));
  if (!sek.ok) ausfaelle.push(q.eintrag(q.bibliotheksnamen, fehlerText(sek)));
  if (!bib.ok) ausfaelle.push(q.eintrag(q.bibliotheken, fehlerText(bib)));
  if (!n30.ok) ausfaelle.push(q.eintrag(q.neu30, fehlerText(n30)));
  if (!st.ok) ausfaelle.push(q.eintrag(q.status, fehlerText(st)));
  if (!f.data) ausfaelle.push(q.eintrag(q.freigaben, fehlerText(f)));

  const jetzt = Date.now();
  const bekannt = alleBekannten();
  const person = new Map((tabelle.data ?? []).map((p) => [p.id, p]));
  const reihenfolge = sek.data ?? [];
  const libNamen = new Map(reihenfolge.map((s) => [s.id, s.name]));
  const akt = verlauf.data ? aktivitaetNachPerson(verlauf.data, Math.floor(jetzt / 1000), sp, 30) : null;
  const letzte = new Map<number, AbspielungMehr>();
  for (const r of verlauf.data ?? []) if (r.start > (letzte.get(r.userId)?.start ?? -1)) letzte.set(r.userId, r);
  const pos = (id: number) => (reihenfolge.findIndex((s) => s.id === id) + 1 || 999);

  const ids = Object.entries(f.data?.nutzer ?? {}).map(([id, libs]) => [Number(id), libs] as const);
  const list: AdminPerson[] = ids.map(([id, libs]) => {
    const t = person.get(id);
    const b = bekannt.get(id);
    const r = letzte.get(id);
    return {
      id,
      ...namen({ friendly: t?.friendly, titel: t?.titel, benutzer: t?.benutzer, guide: b?.name }, id, sp.t),
      avatar: !!t?.avatar,
      bibliotheken: libs === null ? "alle" : [...libs].sort((x, y) => pos(x) - pos(y)).map((l) => ({ id: l, name: libNamen.get(l) ?? sp.t.admin.bibliothekNr(l) })),
      ersterLogin: b?.ersterLogin ?? null,
      letzterLogin: b?.letzterLogin ?? null,
      onboarding: onboardingStatus(b?.stand ?? null, sp),
      geraete: geraeteTitel(b?.stand.geraete ?? [], sp),
      aktivitaet: akt ? (akt.get(id) ?? { plays: 0, plattformen: [], direktPlay: 0, direktStream: 0, umwandlung: 0, sekunden: 0 }) : null,
      zuletztGesehen: t?.zuletztGesehen ?? r?.start ?? null,
      zuletzt: r ? zuletztAus(r, sp) : t ? zuletztAusTabelle(t, sp) : null,
      gesamt: t ? { plays: t.plays, sekunden: t.sekunden } : null,
    };
  });
  const poster = await sichtbareTitel(list.map((p) => p.zuletzt?.poster ?? null), new Set(sicht.map((b) => b.id)));
  for (const { zuletzt } of list) {
    if (zuletzt?.poster != null && !poster.has(zuletzt.poster)) zuletzt.poster = null;
  }

  const seit = Math.floor(jetzt / 1000) - 30 * 86400;
  const alle = (verlauf.data ?? []).filter((r) => r.start >= seit);
  const neu = n30.data;
  return {
    personen: list,
    plattformen: plattformSumme(alle, sp),
    wiedergaben30: verlauf.data ? alle.length : null,
    proTag30: verlauf.data ? proTag(alle.map((r) => r.start), jetzt, sp.zeitzone) : null,
    sekunden30: verlauf.data ? alle.reduce((a, r) => a + (r.dauer ?? 0), 0) : null,
    bibliotheken: (bib.data ?? []).map((b): AdminBibliothek => ({ ...b, neu30: neu ? (neu[b.id] ?? 0) : null })),
    standard: standardIds(infos),
    streams: aktiv.data ?? null,
    dienste: (st.data?.dienste ?? []).map((d) => ({ id: d.id, name: d.name, aktuell: d.aktuell, pct30: d.fenster?.["30d"].pct ?? null })),
    ausfaelle,
    stand: new Date().toISOString(),
  };
}
