import "server-only";
import type { Beliebt, BeliebtListen, Bibliothek, DuStatistik, GeraetNutzung, Kennzahlen, NeuKarte, NeuReihe, Dienst, Quelle, WunschKarte, Regal, Slide, Sammlung, Status, Wiedergaben } from "@/lib/typen";
import { cache, fehlerText } from "./cache";
import { fixtureMode } from "./config";
import { aggregiere } from "./geraete";
import { filmMeta, serienMeta } from "./format";
import { parallel, QuelleFehler } from "./http";
import { aktuell, kumaDienste, verfuegbarkeit } from "./kuma";
import { dienste } from "./dienste";
import { filterSchluessel, istLeer, type Medium } from "@/lib/inhaltsfilter";
import { sammlungAusgeblendet, sammlungRest, sammlungVerborgen, sichtbareTitel, sichtVon, verborgenIn, type Sicht } from "./sichtbarkeit";
import { guidsVon, machineId, meta, neu7, neuesteTitel, neuInBibliothek, sammlungenVon } from "./plex";
import { bibliothekenInfo, bibliothekenQuelle, sichtbare } from "./bibliotheken";
import { AUFFUELLEN_TAGE, auswahl } from "@/lib/karussell";
import { mische, reihenplan } from "@/lib/zuletzt";
import { nachListen } from "@/lib/beliebt";
import { plexBibliothek, plexSammlung, plexTitel } from "@/lib/plex-links";
import { seerrLink } from "./links";
import { instanz } from "./instanz";
import { flach, type Roh } from "@/lib/sammlungen";
import type { Session } from "./session";
import { baueDu, serverZahlen } from "./statistik";
import { sprache } from "./sprache";
import { bibliothekVon, letzteWuensche, zuordnung } from "./seerr";
import { relativ } from "@/lib/admin";
import { beliebtRoh, bibliothekZahlen, eigeneTops, eigeneWiedergaben, reiheDerPerson, spitzeGleichzeitig, streamDaten, streamsJetzt, verlauf, verlaufAlle, wiedergabenProTag, type AbspielungMehr, type EigeneTops, type Schau, type StreamDaten, type Tagesreihe } from "./tautulli";
import fixtures from "./fixtures/daten.json";
import statistikFixtures from "./fixtures/statistik.json";
import { sichtbareVon, type BibliothekInfo } from "@/lib/bibliotheken";

/**
 * Fassade für alle Live-Daten der Oberfläche. Jede Funktion liefert eine Quelle mit Stand und wirft nie:
 * Fehler kommen als { ok: false, fehler, data?, stand? } mit dem letzten guten Stand zurück.
 * FOYER_DATA=fixtures liefert die Testdaten aus fixtures/daten.json (erfundener Server).
 */
const fx = fixtures as unknown as {
  neu: Slide[];
  /** „Zuletzt hinzugefügt“ je Bibliothek-ID; `tage`: wie lange her */
  zuletzt: Record<string, (Omit<Kandidat, "addedAt"> & { tage: number })[]>;
  beliebt: (Omit<Beliebt, "href"> & { ratingKey: string })[];
  kennzahlen: Kennzahlen;
  bibliotheken: Bibliothek[];
  sammlungenRoh: Record<string, Roh[]>;
  bestand: Bestand;
  regale: Record<string, { ratingKey: string; titel: string; poster: string }[]>;
  wiedergaben: Wiedergaben;
  geraete: GeraetNutzung[];
  status: Status;
};

/** Erfundene Wiedergaben einer Person für /statistik */
const fxStat = statistikFixtures as unknown as { stand: number; plays: Tagesreihe; dauer: Tagesreihe; stream: Tagesreihe; tops: Record<string, EigeneTops>; schau: Schau[] };

/** Server-ID der Testdaten, damit Fixture-Links in Plex funktionieren */
const FIXTURE_SERVER = "f0e1d2c3b4a5968778695a4b3c2d1e0f12345678";

const jetzt = () => new Date().toISOString();
const ok = <T>(data: T): Quelle<T> => ({ ok: true, data, stand: jetzt() });

/** Eine Quelle aus mehreren zusammensetzen: ok, wenn alle ok sind; sonst mit Stand der übrigen, solange überall Daten da sind. */
function vereine<T>(quellen: Quelle<unknown>[], bau: (daten: unknown[]) => T): Quelle<T> {
  const fehlend = quellen.find((q) => q.data === undefined && !q.ok);
  if (fehlend && !fehlend.ok) return { ok: false, fehler: fehlend.fehler };
  const data = bau(quellen.map((q) => q.data));
  const stand = quellen.map((q) => q.stand).filter((s): s is string => !!s).sort()[0] ?? jetzt();
  const schlecht = quellen.find((q) => !q.ok);
  return schlecht && !schlecht.ok ? { ok: false, fehler: schlecht.fehler, data, stand } : { ok: true, data, stand };
}

/** Auffangnetz: nichts wirft aus der Fassade heraus */
async function sicher<T>(fn: () => Promise<Quelle<T>>): Promise<Quelle<T>> {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, fehler: e instanceof QuelleFehler ? e.message : "Daten nicht verfügbar" };
  }
}

const bildPfad = (ratingKey: string | number, art: "poster" | "art", w: number) => `/img/${ratingKey}/${art}?w=${w}`;

/** Bibliotheken fürs Karussell und „Zuletzt hinzugefügt“: freigegeben, nicht ausgeblendet, in foyer.yaml nicht abgewählt (Standard: Filme und Serien) */
const karussellVon = (infos: readonly BibliothekInfo[], session: Session) => sichtbareVon(infos, session.libs).filter((b) => b.karussell && b.typ !== "artist");

/**
 * Karussell: alles aus „Filme“ und „Serien“ der letzten 30 Tage, mindestens 20 (aufgefüllt bis 90 Tage),
 * höchstens 60, neueste zuerst. Die Reihenfolge je Aufruf legt die Seite fest (src/lib/karussell.ts → reihenfolge).
 */
export async function neuHinzugefuegt(session: Session): Promise<Quelle<Slide[]>> {
  if (fixtureMode()) return ok(fx.neu);
  const { t } = sprache();
  return sicher(async () => {
    const s = await bibliothekenQuelle();
    if (!s.data) return { ok: false, fehler: fehlerText(s) };
    const libs = karussellVon(s.data, session);
    // Nur die Neuzugänge je Bibliothek liegen im Cache. Die Auswahl braucht bei jeder Ausgabe gültige Labels.
    const je = await Promise.all(libs.map((l) => sicher(async () => {
      const [neu, weg] = await Promise.all([neuInBibliothek(l, AUFFUELLEN_TAGE), verborgenIn(l, session.filter[l.typ])]);
      if (!neu.data) return neu;
      return { ...neu, data: weg.gesperrt ? [] : neu.data.filter((n) => !weg.titel.has(n.ratingKey)) };
    })));
    const gewaehlt = auswahl(je.flatMap((q) => q.data ?? []), Math.floor(Date.now() / 1000));
    const id = gewaehlt.length ? await machineId() : "";
    // Zusammenfassung (fehlt bei Serien in der Folgenliste) und Bewertungen stehen in den Metadaten (Zwischenspeicher 1 h)
    const slides = await parallel(gewaehlt, 8, async (n): Promise<Slide> => {
      const m = await meta(n.ratingKey).catch(() => null);
      const basis = { ratingKey: n.ratingKey, titel: n.titel, art: bildPfad(n.ratingKey, "art", 1280), poster: bildPfad(n.ratingKey, "poster", 300), href: plexTitel(id, n.ratingKey), bewertungen: m?.bewertungen, hinzugefuegt: n.addedAt };
      return n.typ === "movie"
        ? { ...basis, typ: "movie", meta: filmMeta(n.jahr, n.dauerMs, t), summary: n.summary }
        : { ...basis, typ: "show", meta: serienMeta(n.staffel, n.neu, t), summary: m?.summary ?? null };
    });
    return vereine(je.map((q) => ({ ...q, data: q.data ?? [] })), () => slides);
  });
}

/** Wie viele Wiedergaben je Person ausgewertet werden (neueste zuerst); Stream-Daten ändern sich nicht und bleiben 7 Tage im Speicher. */
export const MAX_ANALYSE = 300;

/** Geräte der Person aus den letzten 90 Tagen, Bild und Ton getrennt. */
export async function deineGeraete(session: Session): Promise<Quelle<GeraetNutzung[]>> {
  if (fixtureMode()) return ok(fx.geraete);
  return sicher(async () => {
    const libs = (await sichtbare(session)).map((b) => b.id).sort((a, b) => a - b);
    // Sichtbare Bibliotheken und Inhaltsfilter gehören in den Schlüssel, da das Ergebnis schon gefiltert ist.
    const filter = (["movie", "show", "artist"] as const).map((m) => filterSchluessel(session.filter[m]));
    return cache.hole(`geraete:${JSON.stringify([session.plexId, libs, filter])}`, 10 * 60_000, async () => {
      const [v, sicht] = await Promise.all([verlauf(session.plexId), sichtVon(session)]);
      if (!v.data) throw new QuelleFehler(fehlerText(v));
      const analyse = v.data.slice(0, MAX_ANALYSE);
      const streams = new Map<number, StreamDaten | null>();
      let fehler = 0;
      await parallel(analyse, 6, async (w) => {
        const s = await streamDaten(w.rowId);
        if (s.data !== undefined) streams.set(w.rowId, s.data);
        else fehler++;
      });
      if (analyse.length > 0 && fehler === analyse.length) throw new QuelleFehler("Tautulli: Stream-Daten nicht verfügbar");
      const erlaubt = await sichtbareTitel(analyse.filter((w) => streams.get(w.rowId) && w.titelKey !== null
        && (!sicht.aktiv || (w.medium !== null && sicht.titel(w.medium, w.titelKey)))).map((w) => w.titelKey), new Set(libs));
      return aggregiere(v.data, streams, sprache().t, (w) => w.titelKey !== null && erlaubt.has(w.titelKey));
    }, { timeoutMs: 120_000 });
  });
}

/** Bibliotheken der Person. `alle` nur für die Verwaltung, sonst ohne ausgeblendete (foyer.yaml). */
export async function bibliotheken(session: Session, alle = false): Promise<Quelle<Bibliothek[]>> {
  const [q, infos] = await Promise.all([bibliothekenRoh(session), bibliothekenInfo()]);
  if (alle || !q.data) return q;
  // Ohne Angaben aus foyer.yaml lässt sich Ausgeblendetes nicht erkennen: lieber nichts zeigen
  if (!infos) return { ok: false, fehler: "Bibliotheken nicht verfügbar" };
  const weg = new Set(infos.filter((b) => b.ausblenden).map((b) => b.id));
  return { ...q, data: q.data.filter((b) => !weg.has(b.id)) };
}

/** Freigegebene Bibliotheken mit Anzahlen in der Reihenfolge der Bibliotheksliste. */
async function bibliothekenRoh(session: Session): Promise<Quelle<Bibliothek[]>> {
  const nachId = (infos: readonly BibliothekInfo[]) => new Map(infos.map((b, i) => [b.id, { b, i }]));
  if (fixtureMode()) {
    const infos = nachId((await bibliothekenInfo()) ?? []);
    const alle = fx.bibliotheken.filter((b) => infos.has(b.id)).map((b) => ({ ...b, merkmale: infos.get(b.id)!.b.merkmale }));
    return ok(alle.filter((b) => session.libs.includes(b.id)).sort((a, b) => infos.get(a.id)!.i - infos.get(b.id)!.i));
  }
  return sicher(async () => {
    const [s, z, n] = await Promise.all([bibliothekenQuelle(), bibliothekZahlen(), neu7()]);
    return vereine([s, z, n], ([sek, zahlen, neu]) =>
      (sek as NonNullable<typeof s.data>)
        .filter((l) => session.libs.includes(l.id))
        .map((l): Bibliothek => {
          const c = (zahlen as typeof z.data)?.[l.id];
          return {
            id: l.id,
            name: l.name,
            typ: l.typ,
            merkmale: l.merkmale,
            anzahl: c?.anzahl ?? 0,
            folgen: l.typ !== "movie" ? (c?.kinder ?? null) : null,
            neu7: (neu as typeof n.data)?.[l.id] ?? 0,
          };
        }),
    );
  });
}

/**
 * Sammlungen einer Bibliothek als flache Liste (src/lib/sammlungen.ts). Nur, wenn die Bibliothek freigegeben, nicht ausgeblendet und
 * keine Musikbibliothek ist; die Poster liefert der Bild-Proxy mit derselben Prüfung. Das Inhaltsfilter-Verbergen gilt wie überall.
 */
const zuListe = (roh: Roh[], poster: (rk: string) => string, href: (rk: string) => string): Sammlung[] => {
  const i = instanz();
  return flach(roh.filter((c) => !sammlungAusgeblendet(c.titel, i)), sprache().f, i.sammlungen.oben).map((c) => ({ ratingKey: c.ratingKey, titel: c.titel, anzahl: c.anzahl, typ: c.typ, poster: poster(c.ratingKey), href: href(c.ratingKey) }));
};

export async function sammlungen(session: Session, bibliothek: number): Promise<Quelle<Sammlung[]>> {
  const s = await bibliothekenQuelle();
  if (!s.data) return { ok: false, fehler: fehlerText(s) };
  const lib = sichtbareVon(s.data, session.libs).find((l) => l.id === bibliothek && l.typ !== "artist");
  if (!lib) return ok([]);
  if (fixtureMode()) return ok(zuListe(fx.sammlungenRoh[lib.id] ?? [], (rk) => `/fixtures/sammlungen/${rk}.webp`, (rk) => plexSammlung(FIXTURE_SERVER, rk)));
  return sicher(async () => {
    const f = session.filter[lib.typ];
    const aktiv = !istLeer(f);
    const [q, weg] = await Promise.all([sammlungenVon(lib, aktiv), verborgenIn(lib, f)]);
    // Plex verbirgt eine Sammlung, wenn alle ihre Einträge verborgen sind, sonst zählt sie nur die übrigen
    const sicht = q.data ? { ...q, data: q.data.filter((c) => !(aktiv && c.filterUnsicher) && !sammlungVerborgen(weg, c.titel, c.anzahl)).map((c) => ({ ...c, anzahl: sammlungRest(weg, c.titel, c.anzahl) })) } : q;
    const id = await machineId();
    return vereine([sicht], ([liste]) => zuListe(liste as Roh[], (rk) => bildPfad(rk, "poster", 300), (rk) => plexSammlung(id, rk)));
  });
}

/** Filme und Serien der Person ohne Doppelte (derselbe Film in Filme, 4K und Archiv zählt einmal) */
/** Titel ohne Doppelte je Art; Anime (Merkmal `anime`) nur mit Zugriff auf eine Anime-Bibliothek und dann nicht bei den Serien */
export type Bestand = { filme: number; serien: number; anime?: number };

export async function bestand(session: Session): Promise<Quelle<Bestand>> {
  const s = await bibliothekenQuelle();
  if (!s.data) return { ok: false, fehler: fehlerText(s) };
  const libs = sichtbareVon(s.data, session.libs).filter((l) => l.typ !== "artist");
  const istAnime = (l: BibliothekInfo) => l.merkmale.includes("anime");
  // Fixtures: echte Zahlen ohne Doppelte für alle sichtbaren Bibliotheken (Stand 08.11.2026)
  if (fixtureMode()) return ok(libs.some(istAnime) ? fx.bestand : { filme: fx.bestand.filme, serien: fx.bestand.serien });
  return sicher(async () => {
    const je = await parallel(libs, 2, async (l) => ({ typ: l.typ, q: await guidsVon(l) }));
    return vereine(
      je.map((x) => x.q),
      (listen) => {
        const menge = (wahl: (l: (typeof libs)[number]) => boolean) => new Set(libs.flatMap((l, i) => (wahl(l) ? (listen[i] as string[]) : [])));
        const anime = menge(istAnime);
        const serien = [...menge((l) => l.typ === "show" && !istAnime(l))].filter((g) => !anime.has(g)).length;
        return { filme: menge((l) => l.typ === "movie").size, serien, ...(libs.some(istAnime) && { anime: anime.size }) };
      },
    );
  });
}

/** Titel je Regal (Seite „Bibliothek“) */
export const REGAL_TITEL = 10;
/** So viele neueste Titel je Bibliothek werden geholt, damit nach dem Inhaltsfilter noch genug übrig sind */
const REGAL_FENSTER = 40;

/** Bibliotheken der Person mit Anzahlen und den zuletzt hinzugefügten Titeln. Fehlt ein Regal, bleibt es ohne Poster. */
export async function regale(session: Session): Promise<Quelle<Regal[]>> {
  const b = await bibliotheken(session);
  if (!b.data) return { ok: false, fehler: b.ok ? "Daten nicht verfügbar" : b.fehler };
  if (fixtureMode())
    return ok(
      b.data.map((l) => ({
        ...l,
        href: plexBibliothek(FIXTURE_SERVER, l.id),
        titel: (fx.regale[l.id] ?? []).map((t) => ({ ratingKey: t.ratingKey, titel: t.titel, poster: t.poster, href: plexTitel(FIXTURE_SERVER, t.ratingKey) })),
      })),
    );
  return sicher(async () => {
    const s = await bibliothekenQuelle();
    if (!s.data) return { ok: false, fehler: fehlerText(s) };
    const lib = new Map(s.data.map((l) => [l.id, l]));
    const id = await machineId();
    const data = await parallel(b.data!, 4, async (l): Promise<Regal> => {
      const sek = lib.get(l.id);
      const [t, weg] = sek ? await Promise.all([neuesteTitel(sek, REGAL_FENSTER), verborgenIn(sek, session.filter[sek.typ]).catch(() => null)]) : [null, null];
      const musikfilter = sek?.typ === "artist" && !istLeer(session.filter.artist);
      return {
        ...l,
        href: plexBibliothek(id, l.id),
        // Filter nicht feststellbar (Plex-Fehler): lieber ohne Poster als mit einem verborgenen Titel
        titel: (weg && !weg.gesperrt ? (t?.data ?? []).filter((x) => {
          const key = musikfilter ? x.titelKey : x.ratingKey;
          return !!key && !weg.titel.has(key);
        }).slice(0, REGAL_TITEL) : []).map((x) => ({ ratingKey: x.ratingKey, titel: x.titel, poster: bildPfad(x.ratingKey, "poster", 300), href: plexTitel(id, x.ratingKey) })),
      };
    });
    return b.ok ? ok(data) : { ok: false, fehler: b.fehler, data, stand: b.stand };
  });
}

const reihe = (t: Tagesreihe, name: string) => t.series.find((s) => s.name === name)?.data.map((x) => x ?? 0);
/** Alle Reihen außer „Total“ (das wäre sonst doppelt gezählt) */
const summe = (t: Tagesreihe) => t.categories.map((_, i) => t.series.filter((s) => s.name !== "Total").reduce((a, s) => a + (s.data[i] ?? 0), 0));

/** Wiedergaben des Servers in 30 Tagen, angemeldet mit dem eigenen Anteil. */
export async function wiedergaben(session: Session | null): Promise<Quelle<Wiedergaben>> {
  if (fixtureMode()) {
    const { du, ...rest } = fx.wiedergaben;
    return ok(session ? { ...rest, du } : rest);
  }
  return sicher(async () => {
    const [alle, eigene] = await Promise.all([wiedergabenProTag(), session ? wiedergabenProTag(session.plexId) : null]);
    return vereine([alle, ...(eigene ? [eigene] : [])], ([a, e]) => {
      const t = a as Tagesreihe;
      const w: Wiedergaben = {
        tage: t.categories,
        gesamt: summe(t),
        serien: reihe(t, "TV") ?? t.categories.map(() => 0),
        filme: reihe(t, "Movies") ?? t.categories.map(() => 0),
      };
      if (e) {
        const mein = e as Tagesreihe;
        const nachTag = new Map(mein.categories.map((c, i) => [c, summe(mein)[i]]));
        w.du = t.categories.map((c) => nachTag.get(c) ?? 0);
      }
      return w;
    });
  });
}

/** Tautulli behält gelöschte Titel und kann bei verschobenen Titeln noch die alte Bibliothek melden. */
async function sichtbareZeilen<T extends { ratingKey: number | null }>(zeilen: T[], libs: ReadonlySet<number>): Promise<T[]> {
  const erlaubt = await sichtbareTitel(zeilen.map((z) => z.ratingKey), libs);
  return zeilen.filter((z) => z.ratingKey !== null && erlaubt.has(z.ratingKey));
}

/** Meistgeschaut in 30 Tagen, ohne Namen, je sechs nach Personen, Wiedergaben und Spielzeit. Nur Titel aus den eigenen Bibliotheken (sonst zeigt der Bild-Proxy 404). */
export async function beliebt(session: Session): Promise<Quelle<BeliebtListen>> {
  if (fixtureMode()) return ok(nachListen(fx.beliebt.map(({ ratingKey, ...b }) => ({ ...b, href: plexTitel(FIXTURE_SERVER, ratingKey) }))));
  return sicher(async () => {
    const [r, id, sicht, infos] = await Promise.all([beliebtRoh(), machineId(), sichtVon(session), bibliothekenInfo()]);
    if (!r.data) return { ok: false, fehler: fehlerText(r) };
    const libs = new Set(sichtbareVon(infos ?? [], session.libs).map((b) => b.id));
    const data = nachListen(
      (await sichtbareZeilen(r.data.filter((z) => z.bibliothek !== null && libs.has(z.bibliothek) && sicht.inBibliothek(z.bibliothek, z.ratingKey)), libs))
        .map((z) => ({ titel: z.titel, poster: bildPfad(z.ratingKey, "poster", 300), href: plexTitel(id, String(z.ratingKey)), personen: z.personen, plays: z.plays, sekunden: z.sekunden })),
    );
    return r.ok ? { ok: true, data, stand: r.stand } : { ok: false, fehler: fehlerText(r), data, stand: r.stand };
  });
}

/** So viele Wünsche zeigt die Startseite */
export const WUENSCHE = 20;

/** Zuordnung einmal je Abruf melden, wenn Einträge aus foyer.yaml keine Plex-Bibliothek treffen (nur die Zahl, nie Namen oder Pfade) */
let zuordnungGemeldet = -1;

/**
 * „Zuletzt gewünscht“: die neuesten Wünsche aller aus Seerr, ohne Namen. Nur aus Bibliotheken der Person, die über
 * `seerr.ordner` und `seerr.standard` aus foyer.yaml zugeordnet sind (unbekannter Ordner oder fehlender Standard: nicht gezeigt,
 * kein Ersatz); ausgeblendete Bibliotheken nie. Mit Inhaltsfilter nur sichtbare Titel mit ratingKey. Ohne 4K und ohne abgelehnte.
 * Seerr nicht eingerichtet: leer.
 */
export async function wuensche(session: Session): Promise<Quelle<WunschKarte[]>> {
  if (fixtureMode() || !dienste().seerr) return ok([]);
  const seerr = seerrLink();
  return sicher(async () => {
    const [w, sicht, alle] = await Promise.all([letzteWuensche(), sichtVon(session), bibliothekenInfo()]);
    if (!w.data) return { ok: false, fehler: fehlerText(w) };
    if (!alle) return { ok: false, fehler: "Bibliotheken nicht abrufbar" };
    const z = zuordnung(instanz().seerr, alle);
    if (z.unbekannt !== zuordnungGemeldet) {
      zuordnungGemeldet = z.unbekannt;
      if (z.unbekannt) console.warn(`[foyer.yaml] seerr.ordner/seerr.standard: ${z.unbekannt} ${z.unbekannt === 1 ? "entry" : "entries"} without a matching Plex library, ignored`);
    }
    const erlaubt = new Set(sichtbareVon(alle, session.libs).map((b) => b.id));
    const zugeordnet = w.data.filter((x) => {
      const bib = bibliothekVon(x, z);
      return bib !== null && erlaubt.has(bib) && (x.ratingKey === null ? !sicht.aktiv : sicht.inBibliothek(bib, x.ratingKey));
    });
    const sichtbareKeys = await sichtbareTitel(zugeordnet.map((x) => x.ratingKey), erlaubt, sicht);
    const gesehen = new Set<string>();
    const data = zugeordnet
      .filter((x) => x.ratingKey === null || sichtbareKeys.has(x.ratingKey))
      .filter((x) => {
        const key = `${x.art}:${x.tmdbId}`;
        if (gesehen.has(key)) return false;
        gesehen.add(key);
        return true;
      })
      .slice(0, WUENSCHE)
      .map((x): WunschKarte => ({ tmdbId: x.tmdbId, titel: x.titel, jahr: x.jahr, art: x.art, stand: x.stand, poster: x.poster && `/wunschbild/${x.poster}`, href: seerr ? `${seerr}/${x.art}/${x.tmdbId}` : undefined, wann: relativ(Date.parse(x.am), Date.now(), sprache()) }));
    return w.ok ? { ok: true, data, stand: w.stand } : { ok: false, fehler: fehlerText(w), data, stand: w.stand };
  });
}

export const NEU_REIHE = 20;

/** Ein Titel vor der Auswahl der Reihe: `guid` und `addedAt` ordnen und entdoppeln (lib/zuletzt.ts → mische) */
interface Kandidat {
  ratingKey: string;
  guid?: string;
  addedAt: number;
  titel: string;
  zeile: string;
  poster: string;
}

/**
 * „Zuletzt hinzugefügt“ (Startseite): Reihen nach `zuletzt.modus` (lib/zuletzt.ts): je Bibliothek eine Reihe oder eine für „Filme“ und eine
 * für „Serien“ ohne Doppelte, streng nach Datum, neueste zuerst. Serien aus ihren neuesten Folgen (Staffel und wie viele Folgen neu sind).
 * Gleiche Plex-Abfrage je Bibliothek wie das Karussell (5 min, für alle gleich); Freigabe, Inhaltsfilter und Auswahl danach je Person.
 * Fehlt eine Quelle, fehlt der ganze Abschnitt (kein halbes Bild); leere Reihen entfallen.
 */
export async function zuletztHinzugefuegt(session: Session): Promise<Quelle<NeuReihe[]>> {
  return sicher(async () => {
    const s = await bibliothekenQuelle();
    if (!s.data) return { ok: false, fehler: fehlerText(s) };
    const plan = reihenplan(instanz().zuletzt.modus, s.data, session.libs);
    const fix = fixtureMode();
    const id = fix ? FIXTURE_SERVER : plan.length ? await machineId() : "";
    const jetzt = Date.now();
    const sp = sprache();
    const { t } = sp;
    const von = async (l: BibliothekInfo): Promise<Kandidat[]> => {
      if (fix) return fx.zuletzt[l.id]?.map((x) => ({ ...x, addedAt: Math.floor(jetzt / 1000) - x.tage * 86400 })) ?? [];
      const [neu, weg] = await Promise.all([neuInBibliothek(l, AUFFUELLEN_TAGE), verborgenIn(l, session.filter[l.typ])]);
      if (!neu.data) throw new QuelleFehler("Zuletzt hinzugefügt: Plex nicht erreichbar");
      return weg.gesperrt
        ? []
        : neu.data
            .filter((n) => !weg.titel.has(n.ratingKey))
            .map((n): Kandidat => ({
              ratingKey: n.ratingKey,
              guid: n.guid,
              addedAt: n.addedAt,
              titel: n.titel,
              zeile: n.typ === "movie" ? (n.jahr ? String(n.jahr) : t.zuletzt.film) : [n.staffel ? t.zuletzt.staffel(n.staffel) : null, n.neu > 1 ? t.zuletzt.neueFolgen(n.neu) : null].filter(Boolean).join(" · ") || t.zuletzt.serie,
              poster: bildPfad(n.ratingKey, "poster", 300),
            }));
    };
    const reihen = await Promise.all(
      plan.map(async (r): Promise<NeuReihe> => ({
        art: r.art,
        name: r.name ?? (r.art === "movie" ? t.gemein.filme : t.gemein.serien),
        titel: mische(await Promise.all(r.libs.map(von)), NEU_REIHE).map(
          (n): NeuKarte => ({ ratingKey: n.ratingKey, titel: n.titel, zeile: n.zeile, poster: n.poster, href: plexTitel(id, n.ratingKey), wann: relativ(n.addedAt * 1000, jetzt, sp) }),
        ),
      })),
    );
    return ok(reihen.filter((r) => r.titel.length));
  });
}

/** Startseite „<Name> in Zahlen“: 30 Tage Server und eigener Anteil, Spitze gleichzeitiger Streams, Streams jetzt. Nur Zahlen, nie Namen. */
export async function kennzahlen(session: Session): Promise<Quelle<Kennzahlen>> {
  if (fixtureMode()) return ok(fx.kennzahlen);
  return sicher(async () => {
    const [plays, spitze, jetzt] = await Promise.all([verlaufAlle(30), spitzeGleichzeitig(), streamsJetzt()]);
    return vereine([plays], ([p]) => ({ ...serverZahlen(p as AbspielungMehr[], session.plexId, sprache().zeitzone), spitze: spitze.data ?? null, jetzt: jetzt.ok ? jetzt.data : null }));
  });
}

/** Uptime Kuma: die Dienste aus `kuma.dienste` mit 24 Std., 7 und 30 Tagen. Ohne Kuma (oder ohne Dienste): ok mit leerer Liste, es wird nichts abgerufen. */
export async function status(): Promise<Quelle<Status>> {
  if (fixtureMode()) return ok(fx.status);
  if (!dienste().kuma) return ok({ dienste: [] });
  return sicher(async () => {
    const [jetztQ, fenster] = await Promise.all([aktuell(), verfuegbarkeit()]);
    return vereine([jetztQ, fenster], ([a, f]) => ({
      dienste: kumaDienste().map((d) => ({ ...d, aktuell: (a as Record<string, Dienst["aktuell"]>)[d.id] ?? "unbekannt", fenster: (f as Record<string, Dienst["fenster"]>)[d.id] ?? null })),
    }));
  });
}

/**
 * Statistik für 30 oder 365 Tage: „du“ für die angemeldete Person (`session.plexId`, nie aus einer URL) oder „server“ für alle,
 * anonym (ohne `user_id`, keine Namen, keine Ranglisten von Personen). Poster und Titel in beiden Fällen nur aus Bibliotheken,
 * die die Person sieht, mit ihrem Inhaltsfilter; ausgeblendete nie. Beim Server tragen die Momente keinen Titel (der Verlauf
 * aller nennt keine Bibliothek, also lässt sich die Sichtbarkeit dort nicht prüfen); statt „Meiste Folgen“ gibt es die Spitze.
 */
export async function statistikDu(session: Session, tage: 30 | 365, bereich: "du" | "server" = "du"): Promise<Quelle<DuStatistik>> {
  const infos = (await bibliothekenInfo()) ?? [];
  // Poster und Titel nur aus Bibliotheken, die die Person sieht; ausgeblendete nie
  const roh = { sprache: sprache(), tage, libs: sichtbareVon(infos, session.libs).map((b) => b.id), anime: infos.filter((b) => b.merkmale.includes("anime")).map((b) => b.id) };
  const server = bereich === "server";
  const anonym = (d: DuStatistik): DuStatistik => (server ? { ...d, marathon: d.marathon && { ...d.marathon, haupt: "" }, meisteFolgen: null } : d);
  if (fixtureMode()) {
    return ok(anonym(baueDu({ ...roh, jetzt: fxStat.stand, plays: fxStat.plays, dauer: fxStat.dauer, stream: fxStat.stream, tops: fxStat.tops[tage], schau: fxStat.schau, poster: (rk) => `/fixtures/statistik/${rk}.webp`, href: (rk) => plexTitel(FIXTURE_SERVER, String(rk)), spitze: server ? { anzahl: 5, start: fxStat.stand - 4 * 86400 } : null })));
  }
  return sicher(async () => {
    const p = server ? null : session.plexId;
    // Der Zeitraum davor (für den Vergleich) kommt über 2 × tage Tage; die Reihen sind je Tag, also klein
    const topsP = eigeneTops(p, tage);
    const sichtP = sichtVon(session);
    const libs = new Set(roh.libs);
    const offen = (sicht: Sicht, art: Medium) => (z: { ratingKey: number | null; bibliothek: number | null }) => z.bibliothek !== null && libs.has(z.bibliothek) && (z.ratingKey === null || sicht.titel(art, z.ratingKey));
    // Die Plex-Metadaten der Ranglisten brauchen nur `tops` und `sicht`; sie laufen neben dem langsamen Verlauf (`schau`)
    const zeilenP = Promise.all([topsP, sichtP]).then(([t, sicht]) =>
      Promise.all([sichtbareZeilen(t.data?.serien.filter(offen(sicht, "show")) ?? [], libs), sichtbareZeilen(t.data?.filme.filter(offen(sicht, "movie")) ?? [], libs)]),
    );
    const [plays, dauer, stream, aufl, tops, schau, id, sicht, spitze, [serien, filme]] = await Promise.all([
      reiheDerPerson("get_plays_by_date", p, 2 * tage, "plays"),
      reiheDerPerson("get_plays_by_date", p, 2 * tage, "duration"),
      reiheDerPerson("get_plays_by_stream_type", p, tage),
      reiheDerPerson("get_plays_by_source_resolution", p, tage),
      topsP,
      eigeneWiedergaben(p, tage),
      machineId(),
      sichtP,
      server ? spitzeGleichzeitig(tage) : null,
      zeilenP,
    ]);
    const titelKey = (w: Schau) => w.art === "episode" ? w.serieKey : w.ratingKey;
    const filterErlaubt = (w: Schau) => !sicht.aktiv || (w.art === "movie" ? w.ratingKey !== null && sicht.titel("movie", w.ratingKey) : w.art === "episode" ? w.serieKey !== null && sicht.titel("show", w.serieKey) : true);
    const jetzt = Math.floor(Date.now() / 1000);
    const momente = server ? null : await sichtbareTitel((schau.data ?? []).filter((w) => w.start >= jetzt - tage * 86400 && filterErlaubt(w)).map(titelKey), libs);
    const t = tops.data && { ...tops.data, serien, filme };
    return vereine([plays, dauer, stream, tops, schau], ([a, b, c, , e]) =>
      anonym(
        baueDu({
          ...roh,
          jetzt,
          plays: a as Tagesreihe,
          dauer: b as Tagesreihe,
          stream: c as Tagesreihe,
          aufl: aufl.data ?? null,
          spitze: spitze?.data ?? null,
          tops: t as EigeneTops,
          schau: e as Schau[],
          titelSichtbar: momente ? (w) => {
            const key = titelKey(w);
            return key !== null && momente.has(key) && filterErlaubt(w);
          } : undefined,
          poster: (rk) => bildPfad(rk, "poster", 300),
          href: (rk) => plexTitel(id, String(rk)),
        }),
      ),
    );
  });
}
