import type { ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { beende, jsonAntwort, koerper, lausche, leak, png, raeumeAuf, starteApp, TESTORDNER } from "./leak-helfer";
import { erzeugeSession } from "./sitzung";

/**
 * Einstellungen in der Weboberfläche gegen die gebaute App (docs/security-design.md → Settings write path; `npm run build:leak && npm run test:leak`).
 * Echte HTTP-Anfragen an `next start` mit Schein-plex.tv, Schein-Plex und Schein-Tautulli; jede Instanz hat ihre eigene Datenbank.
 *
 * Server Actions auf HTTP-Ebene: ein POST auf die URL der Seite (`/admin/einstellungen`) mit dem Kopf `Next-Action: <ID>` und den Argumenten
 * als JSON-Liste im Körper (`text/plain`); die Antwort ist ein RSC-Strom, in dem die Zeile hinter `"a":"$@<n>"` das Ergebnis trägt
 * (`{ ok, grund }`). Die ID steht im Build (`.next/server/server-reference-manifest.json`) und im Client-Bundle: ein Angreifer kennt sie.
 * Der Test ruft die Aktionen deshalb genauso auf wie der Browser, nur mit anderen Cookies, Köpfen und Werten.
 */
const SECRET = process.env.FOYER_SESSION_SECRET!;
const WERTE = ["PLEX_TOKEN", "TAUTULLI_KEY", "SEERR_KEY", "FOYER_SESSION_SECRET"].map((k) => [k, process.env[k]] as const);
const OWNER = 1;
/** Hat Bibliotheken 1, 2 und 5 (Filme, Serien, 4K); die Schein-plex.tv nennt nur ihn und den Owner */
const GAST = 4242;
const cookie = (p: number) => `foyer_session=${erzeugeSession({ p, n: p === OWNER ? "Owner" : "Gast", l: p === OWNER ? [] : [1, 2, 5] }, SECRET)}`;

// --- Schein-Welt ---------------------------------------------------------------------------------------------------------------

const SEKT = [
  { key: 1, title: "Filme", type: "movie" },
  { key: 2, title: "Serien", type: "show" },
  { key: 5, title: "Filme - 4K", type: "movie" },
  // Gehört dem Gast nicht: Name und Titel stehen nur beim Owner (Einstellungsseite)
  { key: 7, title: "Konzerte", type: "movie" },
];
const NAME = "Leakhaus";
const AKZENT = "#3a86ff";
const HINWEIS_YAML = "HINWEIS-YAML-START-c4";
/** foyer.yaml der Leak-Instanz: das ist der Zustand, auf den „Zurücksetzen“ zurückführt */
const YAML = `name: ${NAME}
akzent: "${AKZENT}"
hinweise:
  start: ${HINWEIS_YAML}
sammlungen:
  ausblenden: [Sammlung Delta]
bibliotheken:
  - { name: Filme, standard: true }
  - { name: Serien, standard: true }
  - { name: Filme - 4K, merkmale: [4k] }
  - { name: Konzerte }
`;
/** ratingKey → Bibliothek; 711, 712 und 717 sind je das neueste Neue, 714 ist beliebt, 715 läuft gerade (alle drei in 4K) */
const TITEL_BIB: Record<string, number> = { 711: 1, 712: 5, 714: 5, 715: 5, 717: 7, 718: 1, 719: 7, 720: 7, 721: 7 };
const TITEL = { sichtbar: "Neu Sichtbar Alpha", vierK: "Neu Vier K Beta", beliebtVierK: "Beliebt Vier K Delta", beliebtSichtbar: "Beliebt Sichtbar Eta", stream: "Stream Vier K Epsilon", stream7: "Stream Konzert Theta", nichtLaufend: "Konzert Nicht Laufend Iota", ohneBib: "Stream Ohne Bibliothek Kappa", veraltet: "Stream Veraltet Lambda", konzert: "Neu Konzert Zeta" };
const NEU: Record<number, { ratingKey: string; title: string }> = { 1: { ratingKey: "711", title: TITEL.sichtbar }, 5: { ratingKey: "712", title: TITEL.vierK }, 7: { ratingKey: "717", title: TITEL.konzert } };
const TITEL_NAME: Record<string, string> = { 714: TITEL.beliebtVierK, 715: TITEL.stream, 717: TITEL.stream7, 719: TITEL.nichtLaufend, 720: TITEL.ohneBib, 721: TITEL.veraltet, 718: TITEL.beliebtSichtbar };
const SAMMLUNG = { alpha: "Sammlung Alpha", beta: "Sammlung Beta", gamma: "Sammlung Gamma", delta: "Sammlung Delta", vierK: "Sammlung Vier K" };
/** ratingKey, Titel, Bibliothek; Delta blendet foyer.yaml aus */
const SAMMLUNGEN = [[800, SAMMLUNG.alpha, 1], [801, SAMMLUNG.beta, 1], [802, SAMMLUNG.gamma, 1], [803, SAMMLUNG.delta, 1], [804, SAMMLUNG.vierK, 5]] as const;
const sammlungMeta = ([rk, titel, lib]: (typeof SAMMLUNGEN)[number]) => ({ ratingKey: String(rk), type: "collection", title: titel, titleSort: titel, subtype: "movie", childCount: 3, thumb: `/library/metadata/${rk}/thumb/1`, librarySectionID: lib });

function schreibeKonfig(zusatz = ""): string {
  const datei = join(TESTORDNER, `einstellungen${zusatz ? "-live" : ""}.yaml`);
  writeFileSync(datei, YAML + zusatz);
  return datei;
}

/** Weitere laufende Streams für Instanzen, die sie brauchen (der Schein-Tautulli liest die Liste je Anfrage; gesetzt vor dem Start der Instanz) */
let EXTRA_STROEME: Record<string, unknown>[] = [];
let plexTv: Server;
let plex: Server;
let tautulli: Server;
let PLEX_URL: string;
let TAUTULLI_URL: string;

async function starteSchein() {
  // Schein-plex.tv: Owner 1, Gast 4242 mit den Bibliotheken 1, 2 und 5
  plexTv = createServer((req, res) => {
    if (req.url?.includes("/shared_servers")) return res.end('<MediaContainer><SharedServer userID="4242" allLibraries="0"><Section key="1" shared="1"/><Section key="2" shared="1"/><Section key="5" shared="1"/></SharedServer></MediaContainer>');
    if (req.url?.startsWith("/api/v2/user")) return jsonAntwort(res, { id: OWNER, username: "owner" });
    res.statusCode = 404;
    res.end();
  });
  leak.plexTvUrl = await lausche(plexTv);
  plex = createServer((req, res) => {
    const u = new URL(req.url!, "http://plex.test");
    const mc = (x: object) => jsonAntwort(res, { MediaContainer: x });
    const p = u.pathname;
    if (p === "/library/sections") return mc({ Directory: SEKT });
    if (p.endsWith("/label")) return mc({ Directory: [] });
    const neu = (sektion: number) => (NEU[sektion] ? [{ ...NEU[sektion], type: "movie", year: 2026, addedAt: Math.floor(Date.now() / 1000) - 3600, thumb: `/library/metadata/${NEU[sektion].ratingKey}/thumb/1`, guid: `plex://movie/${NEU[sektion].ratingKey}` }] : []);
    const alle = /^\/library\/sections\/(\d+)\/all$/.exec(p);
    if (alle) return mc({ size: neu(Number(alle[1])).length, totalSize: neu(Number(alle[1])).length, Metadata: neu(Number(alle[1])) });
    const samml = /^\/library\/sections\/(\d+)\/collections$/.exec(p);
    if (samml) return mc({ Metadata: SAMMLUNGEN.filter((s) => s[2] === Number(samml[1])).map(sammlungMeta) });
    const m = /^\/library\/metadata\/(\d+)$/.exec(p);
    if (m) {
      const s = SAMMLUNGEN.find((x) => String(x[0]) === m[1]);
      if (s) return mc({ librarySectionID: s[2], Metadata: [sammlungMeta(s)] });
      const n = NEU[TITEL_BIB[m[1]]];
      if (TITEL_BIB[m[1]]) return mc({ librarySectionID: TITEL_BIB[m[1]], Metadata: [{ ratingKey: m[1], type: "movie", title: TITEL_NAME[m[1]] ?? n?.title ?? "Titel", year: 2026, thumb: `/library/metadata/${m[1]}/thumb/1`, art: `/library/metadata/${m[1]}/art/1`, librarySectionID: TITEL_BIB[m[1]] }] });
      res.writeHead(404);
      return res.end();
    }
    if (p === "/photo/:/transcode") return res.setHeader("content-type", "image/png").end(png);
    res.statusCode = 404;
    res.end();
  });
  const tage = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400_000).toISOString().slice(0, 10));
  const reihe = (n: number, namen: string[]) => ({ categories: tage(n), series: namen.map((name) => ({ name, data: tage(n).map(() => 1) })) });
  const beliebt = (rk: number, titel: string, sektion: number) => ({ title: titel, rating_key: rk, section_id: sektion, users_watched: 3, total_plays: 5, total_duration: 3600, media_type: "movie" });
  const strom = { media_type: "movie", year: 2026, state: "playing", view_offset: 60_000, duration: 6_000_000, progress_percent: 1, location: "lan", container: "mkv", stream_container: "mkv", transcode_decision: "direct play", video_decision: "direct play", audio_decision: "direct play", video_full_resolution: "1080p", stream_video_full_resolution: "1080p", product: "Plex for Roku", platform: "Roku", user_id: 4243, friendly_name: "Fremde Person Zett", title: TITEL.stream, full_title: TITEL.stream, rating_key: 715, section_id: 5, library_name: "Filme - 4K", player: "Gerät Zett", ip_address: "203.0.113.55", product_version: "4711.0815.1" };
  // Ein zweiter laufender Stream aus „Konzerte“ (Bibliothek 7), die der Gast nicht geteilt bekommt
  const strom7 = { ...strom, user_id: 4244, friendly_name: "Andere Person Yps", title: TITEL.stream7, full_title: TITEL.stream7, rating_key: 717, section_id: 7, library_name: "Konzerte", player: "Gerät Yps Küche", ip_address: "203.0.113.77", product_version: "4711.0815.2" };
  tautulli = createServer(async (req, res) => {
    const p = new URLSearchParams(await koerper(req));
    const cmd = p.get("cmd") ?? "";
    const daten = ((): unknown => {
      switch (cmd) {
        case "get_activity":
          return { stream_count: 2 + EXTRA_STROEME.length, total_bandwidth: 6000, sessions: [strom, strom7, ...EXTRA_STROEME] };
        case "get_libraries":
          return SEKT.map((s) => ({ section_id: s.key, count: 1, child_count: null }));
        case "get_libraries_table":
          return { data: [] };
        case "get_library_media_info":
          return { total_file_size: 0 };
        case "get_home_stats":
          return [
            { stat_id: "popular_movies", rows: [beliebt(714, TITEL.beliebtVierK, 5), beliebt(718, TITEL.beliebtSichtbar, 1)] },
            ...["popular_tv", "top_movies", "top_tv", "top_libraries", "top_platforms"].map((stat_id) => ({ stat_id, rows: [] })),
          ];
        case "get_plays_by_date":
          return reihe(Number(p.get("time_range")), ["TV", "Movies"]);
        case "get_plays_by_stream_type":
          return reihe(Number(p.get("time_range")), ["Direct Play", "Direct Stream", "Transcode"]);
        case "get_history":
          return { data: [] };
        default:
          return null;
      }
    })();
    jsonAntwort(res, { response: { result: daten === null ? "error" : "success", message: null, data: daten } });
  });
  [PLEX_URL, TAUTULLI_URL] = await Promise.all([lausche(plex), lausche(tautulli)]);
}

// --- Aktionen und Beobachtung ----------------------------------------------------------------------------------------------------

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : [p];
  });
}

/** Aktions-ID aus dem Server-Manifest des Builds (der Name ist der exportierte Name in actions.ts) */
function aktionsId(name: "speichere" | "setzeZurueck"): string {
  const m = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as { node: Record<string, { exportedName: string; workers: Record<string, unknown> }> };
  const treffer = Object.entries(m.node).filter(([, a]) => a.exportedName === name && "app/admin/einstellungen/page" in a.workers);
  expect(treffer, `Aktion ${name} im Manifest`).toHaveLength(1);
  return treffer[0][0];
}

interface Aktionsantwort { status: number; text: string; ergebnis?: { ok: boolean; grund?: string; felder?: string[]; rev?: number } }
interface AktionsOptionen { cookie?: string; /** `null`: ohne Origin-Kopf */ origin?: string | null; pfad?: string; kopf?: Record<string, string> }

/** Ein Aufruf einer Server Action, so wie ihn der Browser sendet (siehe Kopfkommentar) */
async function aktion(basis: string, id: string, args: unknown[], o: AktionsOptionen = {}): Promise<Aktionsantwort> {
  const kopf: Record<string, string> = { "next-action": id, "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", ...o.kopf };
  if (o.cookie) kopf.cookie = o.cookie;
  if (o.origin !== null) kopf.origin = o.origin ?? basis;
  const res = await fetch(basis + (o.pfad ?? "/admin/einstellungen"), { method: "POST", headers: kopf, body: JSON.stringify(args), redirect: "manual" });
  const text = await res.text();
  const ref = /"a":"\$@([0-9a-f]+)"/.exec(text)?.[1];
  const zeile = ref ? text.split("\n").find((z) => z.startsWith(`${ref}:`)) : undefined;
  let ergebnis: Aktionsantwort["ergebnis"];
  try {
    ergebnis = zeile ? JSON.parse(zeile.slice(ref!.length + 1)) : undefined;
  } catch {}
  return { status: res.status, text, ergebnis };
}

type Zeile = { abschnitt: string; wert: string | null; rev: number };
/** Gespeicherte Zeilen aus der Datenbank der laufenden Instanz (Wirkung eines Schreibversuchs, unabhängig von der Oberfläche) */
function dbZeilen(pfad: string): Zeile[] {
  let d: DatabaseSync | undefined;
  try {
    d = new DatabaseSync(pfad, { readOnly: true });
    return d.prepare("select abschnitt, wert, rev from einstellungen order by abschnitt").all() as unknown as Zeile[];
  } catch {
    return []; // Datei oder Tabelle gibt es noch nicht: nichts gespeichert
  } finally {
    d?.close();
  }
}
const revVon = (pfad: string, abschnitt: string) => dbZeilen(pfad).find((z) => z.abschnitt === abschnitt)?.rev ?? 0;
/** Schreibt direkt in die Datenbank, an der App vorbei (Fail-closed-Fälle); `rev` zählt hoch, damit die App die Änderung bemerkt */
function dbSchreibe(pfad: string, abschnitt: string, wert: string) {
  const d = new DatabaseSync(pfad);
  try {
    d.exec("pragma busy_timeout = 5000");
    d.prepare("insert into einstellungen (abschnitt, wert, rev, geaendert, von) values (?, ?, 1, ?, 1) on conflict(abschnitt) do update set wert = excluded.wert, rev = rev + 1")
      .run(abschnitt, wert, new Date().toISOString());
  } finally {
    d.close();
  }
}

/** Seite abrufen; die Nonce (zufällig, steht auch im RSC-Strom) wird entfernt, sonst trifft sie mal ein Muster */
async function hole(basis: string, pfad: string, o: { c?: string; rsc?: boolean; prefetch?: boolean; kopf?: Record<string, string> } = {}) {
  const rsc = o.rsc || o.prefetch;
  const url = basis + pfad + (rsc ? `${pfad.includes("?") ? "&" : "?"}_rsc` : "");
  const headers = { ...(o.c ? { cookie: o.c } : {}), ...(rsc ? { rsc: "1" } : {}), ...(o.prefetch ? { "next-router-prefetch": "1", purpose: "prefetch" } : {}), ...o.kopf };
  let res = await fetch(url, { headers, redirect: "manual" });
  // Ein Prefetch ohne Cache-Kennung (`_rsc=<Hash>`) beantwortet Next mit einer Umleitung auf dieselbe Adresse mit Kennung (wie der Router sie schickt);
  // der Sperre der Anwendung (Umleitung auf /login) wird nicht gefolgt
  const ziel = res.headers.get("location");
  if (o.prefetch && res.status === 307 && ziel && new URL(ziel, basis).pathname === new URL(url).pathname) {
    await res.body?.cancel();
    const u = new URL(url);
    const kennung = new URL(ziel, basis).searchParams.getAll("_rsc").pop();
    u.searchParams.delete("_rsc");
    u.searchParams.set("_rsc", kennung ?? "");
    res = await fetch(u, { headers, redirect: "manual" });
  }
  const t = await res.text();
  const nonce = /nonce="([^"]+)"/.exec(t)?.[1] ?? /"nonce":"([^"]+)"/.exec(t)?.[1];
  return { res, status: res.status, text: nonce ? t.replaceAll(nonce, "") : t, kopf: [...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n") };
}
const titelVon = (text: string) => /<title>([^<]*)<\/title>/.exec(text)?.[1];
const nichtDrin = (text: string, begriffe: readonly string[], wo: string) => { for (const b of begriffe) expect(text.includes(b), `„${b}“ in ${wo}`).toBe(false); };
const istDrin = (text: string, begriffe: readonly string[], wo: string) => { for (const b of begriffe) expect(text.includes(b), `„${b}“ fehlt in ${wo}`).toBe(true); };

/** Aus Bibliothek und Sammlungsliste des Gasts (4242), HTML und RSC aller Seiten, die Titel, Bibliotheken oder Sammlungen zeigen */
const GAST_SEITEN = ["/", "/bibliothek", "/sammlungen", "/sammlungen?bereich=5", "/hilfe", "/hilfe/welche-bibliothek", "/statistik", "/geraete"];

// --- Hauptinstanz: Lesen, abgelehnte Schreibversuche, Wirkung, Fail closed ----------------------------------------------------------------

describe("Einstellungen: Lesen, Schreiben, Wirkung für andere", () => {
  let APP: string;
  let app: ChildProcess;
  let dbPfad: string;
  let SPEICHERE: string;
  let ZURUECK: string;
  const gast = cookie(GAST);
  const owner = cookie(OWNER);

  beforeAll(async () => {
    await starteSchein();
    ({ basis: APP, prozess: app, dbPfad } = await starteApp({ PLEX_URL, TAUTULLI_URL, FOYER_CONFIG: schreibeKonfig() }));
    SPEICHERE = aktionsId("speichere");
    ZURUECK = aktionsId("setzeZurueck");
  });
  afterAll(async () => {
    await beende(app);
    plexTv?.close();
    plex?.close();
    tautulli?.close();
  });

  /**
   * Der Owner darf 30 Aktionen je Minute (Nachfüllung 0,5 je Sekunde); die Fälle hier brauchen mehr. Kommt `limit`, wartet der Aufruf und
   * versucht es erneut. Das eigentliche Limit prüft die eigene Instanz unten. Abgelehnte Aufrufe vor dem Limit (Gast, Origin) warten nie.
   */
  const mitLimit = async (f: () => Promise<Aktionsantwort>): Promise<Aktionsantwort> => {
    for (let i = 0; i < 60; i++) {
      const r = await f();
      if (r.ergebnis?.grund !== "limit") return r;
      await new Promise((ok) => setTimeout(ok, 2000));
    }
    throw new Error("Das Limit der Einstellungsaktionen löst sich nicht");
  };
  const speichere = (abschnitt: unknown, rev: unknown, wert: unknown, o?: AktionsOptionen) => mitLimit(() => aktion(APP, SPEICHERE, [abschnitt, rev, wert], { cookie: owner, ...o }));
  const zuruecksetzen = (abschnitt: unknown, rev: unknown, o?: AktionsOptionen) => mitLimit(() => aktion(APP, ZURUECK, [abschnitt, rev], { cookie: owner, ...o }));
  const aktuelleRev = (a: string) => revVon(dbPfad, a);
  /** Gespeichert, mit der gerade gültigen Revision; das Ergebnis muss `ok` sein */
  const sichere = async (abschnitt: string, wert: unknown) => {
    const r = await speichere(abschnitt, aktuelleRev(abschnitt), wert);
    expect(r.ergebnis, `${abschnitt} speichern: ${r.status} ${r.text.slice(0, 200)}`).toMatchObject({ ok: true });
    return r;
  };
  const gastSeiten = async () => {
    const teile: string[] = [];
    for (const pfad of GAST_SEITEN) for (const rsc of [false, true]) {
      const { status, text } = await hole(APP, pfad, { c: gast, rsc });
      expect(status, `${pfad}${rsc ? " (RSC)" : ""} für den Gast`).toBe(200);
      teile.push(text);
    }
    return teile.join("\n");
  };
  const live = async () => {
    const res = await fetch(`${APP}/api/live`, { headers: { cookie: gast } });
    expect(res.status).toBe(200);
    return res.text();
  };
  const bild = async (pfad: string, o: { ifNoneMatch?: string } = {}) => (await fetch(APP + pfad, { headers: { cookie: gast, ...(o.ifNoneMatch ? { "if-none-match": o.ifNoneMatch } : {}) } })).status;
  /** Zeilen vor und nach einem abgelehnten Schreibversuch: nichts hat sich in der Datenbank geändert */
  const unveraendert = async (wer: () => Promise<unknown>, was: string) => {
    const vorher = dbZeilen(dbPfad);
    await wer();
    expect(dbZeilen(dbPfad), `Datenbank nach: ${was}`).toEqual(vorher);
  };
  const nurStandard = async (wo: string) => {
    const text = await gastSeiten();
    istDrin(text, [NAME, HINWEIS_YAML, "Filme - 4K", TITEL.sichtbar, TITEL.vierK, SAMMLUNG.alpha, SAMMLUNG.beta], wo);
    nichtDrin(text, [SAMMLUNG.delta, "Konzerte", TITEL.konzert], wo);
  };

  it("Schein-Dienste antworten und der Gast sieht den Ausgangszustand (sonst prüften die Fälle unten nichts)", async () => {
    await nurStandard("dem Ausgangszustand");
    const text = await gastSeiten();
    istDrin(text, [SAMMLUNG.vierK, TITEL.beliebtVierK, `/img/712/`, `/img/804/`], "dem Ausgangszustand");
    expect(await live()).toContain(TITEL.stream);
    for (const rk of [711, 712, 714, 715, 800, 801, 804]) expect(await bild(`/img/${rk}/poster`), `Bild ${rk}`).toBe(200);
    // Delta blendet foyer.yaml aus, Konzerte teilt der Gast nicht
    for (const rk of [803, 717]) expect(await bild(`/img/${rk}/poster`), `Bild ${rk}`).toBe(404);
    expect(dbZeilen(dbPfad)).toEqual([]);
  });

  // ---- 1. Lesen -------------------------------------------------------------------------------------------------------------------

  it("Lesen: ausgeloggt Umleitung auf die Anmeldung ohne Inhalt, als Gast 404; HTML, RSC und Prefetch", async () => {
    const seiteOwner = await hole(APP, "/admin/einstellungen", { c: owner });
    expect(seiteOwner.status).toBe(200);
    // Was nur diese Seite oder der Owner kennt: Bibliothek ohne Freigabe, ausgeblendete Sammlung, YAML-Text, Hinweistext, Namen der Sammlungen und Bibliotheken
    // und die Texte der Seite („Einstellungen“ allein steht auch in Hilfetexten)
    const nurOwner = ["Konzerte", SAMMLUNG.delta, SAMMLUNG.alpha, SAMMLUNG.vierK, "plexWebUrl", HINWEIS_YAML, "Einstellungen werden geladen", "Auf dieser Seite"];
    istDrin(seiteOwner.text, ["Auf dieser Seite"], "der Einstellungsseite des Owners");
    for (const art of [{}, { rsc: true }, { prefetch: true }]) {
      const wo = JSON.stringify(art);
      const aus = await hole(APP, "/admin/einstellungen", art);
      expect(aus.status, `ausgeloggt ${wo}`).toBe(307);
      expect(new URL(aus.res.headers.get("location")!, APP).pathname, wo).toBe("/login");
      expect(aus.res.headers.get("location"), wo).toContain("next=%2Fadmin%2Feinstellungen");
      expect(aus.text, wo).toBe(new URL(aus.res.headers.get("location")!, APP).pathname + new URL(aus.res.headers.get("location")!, APP).search);
      const g = await hole(APP, "/admin/einstellungen", { c: gast, ...art });
      // HTML: echtes 404. RSC und Prefetch: Next hat den Strom schon mit 200 begonnen und meldet das 404 im Strom (`NEXT_HTTP_ERROR_FALLBACK;404`,
      // so verarbeitet es der Router); der Strom trägt die Seitenhülle samt Titel der Seite, aber nichts von ihren Daten
      if ("rsc" in art || "prefetch" in art) {
        expect([200, 404], `Gast ${wo}`).toContain(g.status);
        // (ein Prefetch bekommt von Next nur das Gerüst ohne die dynamische Seite, also auch kein Ergebnis der Seite)
        if ("rsc" in art) expect(g.text, `Gast ${wo}`).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
      } else expect(g.status, `Gast ${wo}`).toBe(404);
      nichtDrin(g.text, nurOwner, `der 404 für den Gast (${wo})`);
      nichtDrin(g.text + g.kopf, WERTE.map(([, v]) => v!), `der 404 für den Gast (${wo})`);
      expect(g.text, `Gast ${wo}`).not.toMatch(/X-Plex-Token|127\.0\.0\.1:[789]\b/);
    }
  });

  it("Lesen als Owner: 200, ohne Zugangsdaten und interne Adressen in HTML, RSC und Köpfen; die YAML nennt keine Zugänge", async () => {
    const intern = [...WERTE.map(([, v]) => v!), new URL(PLEX_URL).host, new URL(TAUTULLI_URL).host, "NUTZERTOKEN"];
    for (const art of [{}, { rsc: true }]) {
      const o = await hole(APP, "/admin/einstellungen", { c: owner, ...art });
      const wo = `/admin/einstellungen${art.rsc ? " (RSC)" : ""} als Owner`;
      expect(o.status, wo).toBe(200);
      // die YAML („Sichern“) und die Listen aus Plex stehen wirklich in der Antwort, sonst fände die Suche unten nichts
      istDrin(o.text, ["plexWebUrl", SAMMLUNG.delta, "Konzerte"], wo);
      nichtDrin(o.text + o.kopf, intern, wo);
      expect(o.text, wo).not.toMatch(/X-Plex-Token|plex\.tv\/users|127\.0\.0\.1:[789]\b|@[\w-]+\.[a-z]{2,}/i);
      expect(o.res.headers.get("cache-control") ?? "", wo).toMatch(/private|no-store/);
    }
  });

  it("Die Aktions-IDs stehen im Client-Bundle: der Angreifer kennt sie (Grundlage der Schreibfälle)", () => {
    const bundle = dateien(".next/static").filter((f) => f.endsWith(".js")).map((f) => readFileSync(f, "latin1")).join("\n");
    for (const id of [SPEICHERE, ZURUECK]) expect(bundle.includes(id), `Aktions-ID ${id.slice(0, 8)}… im Bundle`).toBe(true);
  });

  // ---- 2. Schreiben wird abgelehnt, nichts ändert sich ---------------------------------------------------------------------------------

  /**
   * Gäste kennen die Aktions-ID (siehe Test oben, sie steht im Bundle) und rufen die Aktion mit ihrem gültigen Cookie
   * genau so auf wie der Owner. Die Aktion muss selbst ablehnen (`gesperrt`, nie mehr verraten), die Datenbank bleibt unverändert.
   */
  it("Gast mit bekannter Aktions-ID kann nichts speichern oder zurücksetzen", async () => {
    await unveraendert(async () => {
      for (const [name, r] of [
        ["speichere", await speichere("allgemein", 0, { name: "Gast-Name" }, { cookie: gast })],
        ["speichere (Bibliotheken)", await speichere("bibliotheken", 0, [{ name: "Filme", standard: true, ausblenden: true }], { cookie: gast })],
        ["setzeZurueck", await zuruecksetzen("allgemein", 0, { cookie: gast })],
      ] as const) {
        expect(r.status, name).toBe(200);
        expect(r.ergebnis, `${name}: ${r.text.slice(0, 200)}`).toEqual({ ok: false, grund: "gesperrt" });
      }
      // dieselbe ID an eine andere Seite des Gasts: kein Weg um die Prüfung herum
      for (const pfad of ["/", "/bibliothek"]) {
        const r = await speichere("allgemein", 0, { name: "Gast-Name" }, { cookie: gast, pfad });
        expect(r.ergebnis?.ok, `Gast-Aufruf an ${pfad}`).not.toBe(true);
      }
    }, "Gast-Aktionen");
    expect(titelVon((await hole(APP, "/", { c: gast })).text)).not.toContain("Gast-Name");
    expect(await gastSeiten()).not.toContain("Gast-Name");
  });

  it("ohne Cookie: die Aktion läuft nicht, leere Antwort", async () => {
    await unveraendert(async () => {
      for (const pfad of ["/admin/einstellungen", "/"]) {
        const r = await speichere("allgemein", 0, { name: "Ohne-Cookie" }, { cookie: undefined, pfad });
        expect(r.status, pfad).toBe(404);
        expect(r.text, pfad).toBe("");
        expect(r.ergebnis, pfad).toBeUndefined();
      }
      const z = await zuruecksetzen("allgemein", 0, { cookie: undefined });
      expect(z.status).toBe(404);
      expect(z.text).toBe("");
    }, "Aktionen ohne Cookie");
  });

  it("Owner mit fremdem Origin: abgelehnt (Proxy 403); mit Origin null nur, wenn der Browser same-origin meldet, und dann lehnt die Aktion ab", async () => {
    await unveraendert(async () => {
      for (const origin of ["https://evil.example", "http://127.0.0.1:1", `${APP}.evil.example`, "null"]) {
        const r = await speichere("allgemein", 0, { name: "Fremd" }, { origin });
        expect(r.status, origin).toBe(403);
        expect(r.ergebnis, origin).toBeUndefined();
      }
      // `null` plus „same-origin“ lässt der Proxy für Formulare durch; danach lehnt Next den Origin selbst ab (500 ohne Ergebnis), und käme er
      // durch, sagte die Aktion `gesperrt` (originErlaubt). Beides ist eine Ablehnung; ein Erfolg wäre die Lücke.
      const r = await speichere("allgemein", 0, { name: "Fremd" }, { origin: "null", kopf: { "sec-fetch-site": "same-origin" } });
      expect(r.ergebnis?.ok, `null same-origin: ${r.status}`).not.toBe(true);
      expect(r.ergebnis ? r.ergebnis.grund : r.status, "null same-origin").toBe(r.ergebnis ? "gesperrt" : 500);
      const z = await zuruecksetzen("allgemein", 0, { origin: "https://evil.example" });
      expect(z.status).toBe(403);
    }, "Aktionen mit fremdem Origin");
    expect(await gastSeiten()).not.toContain("Fremd");
  });

  it("Owner OHNE Origin-Kopf: Proxy und Next lassen es durch, die Aktion lehnt mit `gesperrt` ab", async () => {
    await unveraendert(async () => {
      const r = await speichere("allgemein", 0, { name: "Ohne Origin" }, { origin: null });
      expect(r.status).toBe(200);
      expect(r.ergebnis, r.text.slice(0, 200)).toEqual({ ok: false, grund: "gesperrt" });
      const z = await zuruecksetzen("allgemein", 0, { origin: null });
      expect(z.ergebnis).toEqual({ ok: false, grund: "gesperrt" });
      // auch mit dem Kopf `Sec-Fetch-Site: same-origin` ändert sich nichts
      const s = await speichere("allgemein", 0, { name: "Ohne Origin" }, { origin: null, kopf: { "sec-fetch-site": "same-origin" } });
      expect(s.ergebnis).toEqual({ ok: false, grund: "gesperrt" });
    }, "Aktionen ohne Origin");
    expect(await gastSeiten()).not.toContain("Ohne Origin");
  });

  it("veraltete Revision: `konflikt`, der neuere Stand bleibt", async () => {
    const erst = await sichere("allgemein", { name: "Stand Eins" });
    expect(erst.ergebnis).toEqual({ ok: true, rev: 1 });
    const zweit = await sichere("allgemein", { name: "Stand Zwei" });
    expect(zweit.ergebnis).toEqual({ ok: true, rev: 2 });
    await unveraendert(async () => {
      // der „andere Tab“ kennt noch Revision 1 (und 0)
      for (const rev of [1, 0]) {
        const r = await speichere("allgemein", rev, { name: "Stand Alt" });
        expect(r.ergebnis, `rev ${rev}`).toEqual({ ok: false, grund: "konflikt" });
      }
      expect((await zuruecksetzen("allgemein", 1)).ergebnis).toEqual({ ok: false, grund: "konflikt" });
    }, "veraltete Revision");
    const text = await gastSeiten();
    istDrin(text, ["Stand Zwei"], "dem Stand nach dem Konflikt");
    nichtDrin(text, ["Stand Alt", "Stand Eins"], "dem Stand nach dem Konflikt");
    // Zurücksetzen behält die Zeile und zählt weiter: die Revision 2 gilt auch danach nicht mehr
    expect((await zuruecksetzen("allgemein", 2)).ergebnis).toEqual({ ok: true, rev: 3 });
    expect(dbZeilen(dbPfad).find((z) => z.abschnitt === "allgemein")).toMatchObject({ wert: null, rev: 3 });
    expect((await speichere("allgemein", 2, { name: "Stand Alt" })).ergebnis).toEqual({ ok: false, grund: "konflikt" });
    await nurStandard("dem zurückgesetzten Zustand");
  });

  it("ungültige Werte: `ungueltig`, nichts gespeichert, nichts davon im HTML", async () => {
    const ANGRIFF = "red; background:url(x)";
    const LANG = "N".repeat(61);
    const fall: [string, unknown, unknown, string[]?][] = [
      ["Akzent mit CSS", "allgemein", { akzent: ANGRIFF }, ["allgemein.akzent"]],
      ["Akzent mit </style>", "allgemein", { akzent: "#ffffff;}</style><script>alert(1)</script>" }, ["allgemein.akzent"]],
      ["Akzent ohne Raute", "allgemein", { akzent: "3a86ff" }, ["allgemein.akzent"]],
      ["Name mit 61 Zeichen", "allgemein", { name: LANG }, ["allgemein.name"]],
      ["unbekanntes Feld", "allgemein", { name: "Eigen-q9", style: "x" }, ["allgemein"]],
      ["unbekannter Abschnitt", "plexToken", { name: "x" }, ["abschnitt"]],
      ["Abschnitt aus Prototyp", "__proto__", {}, ["abschnitt"]],
      ["Abschnitt keine Zeichenkette", ["allgemein"], { name: "x" }, ["abschnitt"]],
      ["Hinweis zu lang", "hinweise", { start: "H".repeat(1001) }, ["hinweise.start"]],
      ["Hinweis mit unbekanntem Ort", "hinweise", { start: "ok", ueberall: "x" }, ["hinweise"]],
      ["Modus unbekannt", "zuletzt", { modus: "alles" }, ["zuletzt.modus"]],
      ["Bibliothek mit unbekanntem Feld", "bibliotheken", [{ name: "Filme", standard: true, pfad: "/etc/q9" }], ["bibliotheken.0"]],
      ["doppelter Bibliotheksname", "bibliotheken", [{ name: "Filme" }, { name: "Filme" }], ["bibliotheken.1.name"]],
      ["Auflösung unbekannt", "bibliotheken", [{ name: "Filme", bis: 720 }], ["bibliotheken.0.bis"]],
      ["Wert null", "sammlungen", null],
      ["Wert Zeichenkette", "sammlungen", "ausblenden"],
      ["zu viele Sammlungen", "sammlungen", { ausblenden: Array.from({ length: 501 }, (_, i) => `S${i}`), oben: [] }, ["sammlungen.ausblenden"]],
      ["zu großer Wert (über 64 KiB)", "hinweise", { start: "x".repeat(70_000) }, ["hinweise"]],
      ["zu großer Wert in einer Liste", "sammlungen", { ausblenden: Array.from({ length: 400 }, (_, i) => `${"x".repeat(190)}${i}`), oben: [] }, ["sammlungen"]],
    ];
    const verboten = [ANGRIFF, LANG, "background:url", "</style><script>", "Eigen-q9", "/etc/q9", "x".repeat(200), "S100"];
    await unveraendert(async () => {
      for (const [was, abschnitt, wert, felder] of fall) {
        const r = await speichere(abschnitt, 0, wert);
        expect(r.ergebnis, `${was}: ${r.status} ${r.text.slice(0, 160)}`).toMatchObject({ ok: false, grund: "ungueltig" });
        if (felder) expect(r.ergebnis?.felder, was).toEqual(felder);
        // die Fehlerantwort nennt Pfade, nie die Werte
        nichtDrin(r.text, [ANGRIFF, LANG, "background:url", "/etc/q9", "Eigen-q9", "x".repeat(200)], `der Antwort auf „${was}“`);
      }
      // Revision: negativ, Bruch, Zeichenkette, zu groß, fehlend
      for (const rev of [-1, 1.5, "0", 2 ** 60, null, undefined, { rev: 0 }]) {
        const r = await speichere("allgemein", rev, { name: "Revision-q9" });
        expect(r.ergebnis, `rev ${String(rev)}`).toMatchObject({ ok: false, grund: "ungueltig", felder: ["rev"] });
      }
      expect((await zuruecksetzen("allgemein", -1)).ergebnis).toMatchObject({ ok: false, grund: "ungueltig" });
      expect((await zuruecksetzen("nichts", 0)).ergebnis).toMatchObject({ ok: false, grund: "ungueltig", felder: ["abschnitt"] });
    }, "ungültige Werte");
    // Auch nicht auf Seiten, die Name, Akzent und Hinweise ausgeben
    const sichtbar = [...(await Promise.all([gastSeiten(), ...["/login", "/login/fertig"].flatMap((p) => [false, true].map((rsc) => hole(APP, p, { rsc }).then((x) => x.text))), hole(APP, "/admin/einstellungen", { c: owner }).then((x) => x.text)]))].join("\n");
    nichtDrin(sichtbar, [...verboten, "Revision-q9"], "irgendeiner Seite nach den ungültigen Werten");
    expect(sichtbar).not.toMatch(/--accent:red|--accent:#ffffff|<script>alert/);
  });

  // ---- 3. Wirkung für andere, sofort ---------------------------------------------------------------------------------------------------

  it("Owner blendet die 4K-Bibliothek aus: Name, Titel, Sammlungen und Poster sind beim Gast sofort weg, auch Bilder per ETag", async () => {
    const GEHEIM = ["Filme - 4K", TITEL.vierK, TITEL.beliebtVierK, TITEL.stream, SAMMLUNG.vierK, "/img/712/", "/img/714/", "/img/715/", "/img/804/"];
    // Vorher: die Titel sind da, die ETags gelten
    const etags = new Map<string, string>();
    for (const rk of [712, 714, 715, 804]) {
      const res = await fetch(`${APP}/img/${rk}/poster`, { headers: { cookie: gast } });
      expect(res.status, `Bild ${rk} vorher`).toBe(200);
      etags.set(`/img/${rk}/poster`, res.headers.get("etag")!);
      expect((await fetch(`${APP}/img/${rk}/poster`, { headers: { cookie: gast, "if-none-match": etags.get(`/img/${rk}/poster`)! } })).status, `304 für ${rk} vorher`).toBe(304);
    }
    // Der laufende Stream kommt erst über /api/live auf die Seite (Client), die übrigen stehen im HTML
    istDrin(await gastSeiten(), GEHEIM.filter((g) => !g.startsWith("/img/") && g !== TITEL.stream), "den Seiten vor dem Ausblenden");
    expect(await live()).toContain(TITEL.stream);
    const liste = [{ name: "Filme", standard: true }, { name: "Serien", standard: true }, { name: "Filme - 4K", merkmale: ["4k"], ausblenden: true }, { name: "Konzerte" }];
    await sichere("bibliotheken", liste);
    // Jetzt, ohne zu warten: neue Anfragen des Gasts
    const text = await gastSeiten();
    nichtDrin(text, GEHEIM, "den Seiten des Gasts nach dem Ausblenden");
    nichtDrin(await live(), [TITEL.stream, "Fremde Person Zett", "/img/715/", "203.0.113."], "/api/live des Gasts");
    // die übrigen Bibliotheken laufen weiter
    istDrin(text, [TITEL.sichtbar, TITEL.beliebtSichtbar, SAMMLUNG.alpha, "Serien"], "den Seiten nach dem Ausblenden");
    for (const rk of [712, 714, 715, 804]) {
      const pfad = `/img/${rk}/poster`;
      expect(await bild(pfad), `Bild ${rk}`).toBe(404);
      expect(await bild(pfad, { ifNoneMatch: etags.get(pfad) }), `Bild ${rk} mit dem zuvor gültigen ETag`).toBe(404);
      expect(await bild(`/img/${rk}/art?w=1280`), `Hintergrund ${rk}`).toBe(404);
    }
    expect(await bild("/img/711/poster")).toBe(200);
    // Der Owner sieht die Bibliothek in der Verwaltung weiterhin (Ausblenden ist Darstellung, siehe docs/security-design.md)
    istDrin((await hole(APP, "/admin/einstellungen", { c: owner })).text, ["Filme - 4K"], "der Einstellungsseite des Owners");
  });

  it("Sammlung ausblenden (Schreibweise egal), anpinnen, und ausgeblendet schlägt angepinnt", async () => {
    const sammlungen = async (rsc = false) => (await hole(APP, "/sammlungen", { c: gast, rsc })).text;
    // Erste Fundstelle des Namens (Titelattribut der Kachel, im HTML wie im RSC-Strom); die Reihenfolge der Kacheln ist die der Fundstellen
    const reihe = (text: string, ...namen: string[]) => namen.map((n) => text.indexOf(n));
    // Ausgang (foyer.yaml): Alpha, Beta, Gamma in dieser Reihenfolge, Delta ausgeblendet
    for (const rsc of [false, true]) {
      const t = await sammlungen(rsc);
      istDrin(t, [SAMMLUNG.alpha, SAMMLUNG.beta, SAMMLUNG.gamma], "/sammlungen im Ausgang");
      nichtDrin(t, [SAMMLUNG.delta], "/sammlungen im Ausgang");
    }
    // Ausblenden: Beta (kleingeschrieben angegeben) verschwindet; das Speichern ersetzt die Liste aus foyer.yaml, also ist Delta jetzt sichtbar
    await sichere("sammlungen", { ausblenden: ["sammlung beta"], oben: [] });
    for (const rsc of [false, true]) {
      const t = await sammlungen(rsc);
      nichtDrin(t, [SAMMLUNG.beta, "/img/801/"], `/sammlungen${rsc ? " (RSC)" : ""} nach dem Ausblenden`);
      istDrin(t, [SAMMLUNG.alpha, SAMMLUNG.delta], `/sammlungen${rsc ? " (RSC)" : ""} nach dem Ausblenden`);
    }
    nichtDrin(await gastSeiten(), [SAMMLUNG.beta, "/img/801/"], "irgendeiner Seite des Gasts");
    expect(await bild("/img/801/poster"), "Beta").toBe(404);
    expect(await bild("/img/803/poster"), "Delta, jetzt nicht mehr ausgeblendet").toBe(200);
    // Anpinnen: Gamma steht vor Alpha (sonst alphabetisch)
    await sichere("sammlungen", { ausblenden: [SAMMLUNG.delta], oben: [SAMMLUNG.gamma] });
    for (const rsc of [false, true]) {
      const t = await sammlungen(rsc);
      const [gamma, alpha, beta] = reihe(t, SAMMLUNG.gamma, SAMMLUNG.alpha, SAMMLUNG.beta);
      expect(gamma, `Gamma${rsc ? " (RSC)" : ""}`).toBeGreaterThan(-1);
      expect(gamma, `Gamma vor Alpha${rsc ? " (RSC)" : ""}`).toBeLessThan(alpha);
      expect(alpha).toBeLessThan(beta);
      nichtDrin(t, [SAMMLUNG.delta, "/img/803/"], "/sammlungen mit angepinnter Sammlung");
    }
    expect(await bild("/img/803/poster"), "Delta wieder ausgeblendet").toBe(404);
    // Ausgeblendet schlägt angepinnt
    await sichere("sammlungen", { ausblenden: [SAMMLUNG.beta], oben: [SAMMLUNG.beta, SAMMLUNG.gamma] });
    const t = await sammlungen();
    nichtDrin(t, [SAMMLUNG.beta, "/img/801/"], "/sammlungen mit ausgeblendeter und angepinnter Sammlung");
    expect(t.indexOf(SAMMLUNG.gamma)).toBeLessThan(t.indexOf(SAMMLUNG.alpha));
    expect(await bild("/img/801/poster")).toBe(404);
  });

  it("Name, Hinweis und Akzent aus der Oberfläche: bei Angemeldeten sofort; auf /login der Name und der Akzent (öffentlich, nur eine Farbe), nie der Hinweis", async () => {
    const NEU_NAME = "Zweites Haus";
    const AKZENT_NEU = "#ff006e";
    const HINWEIS_UI = "HINWEIS-UI-START-c4";
    await sichere("allgemein", { name: NEU_NAME, akzent: AKZENT_NEU });
    await sichere("hinweise", { start: `${HINWEIS_UI} <b>nicht fett</b>` });
    for (const rsc of [false, true]) {
      const { text } = await hole(APP, "/", { c: gast, rsc });
      const wo = `der Startseite des Gasts${rsc ? " (RSC)" : ""}`;
      // im HTML als style-Attribut, im RSC-Strom als Eigenschaft des Elements
      istDrin(text, [NEU_NAME, HINWEIS_UI, rsc ? `"--accent":"${AKZENT_NEU}"` : `--accent:${AKZENT_NEU}`], wo);
      nichtDrin(text, [HINWEIS_YAML, AKZENT], wo);
      // als Text, nie als HTML (im RSC-Strom steht der Text als Zeichenkette, gerendert wird er vom Client als Text)
      if (!rsc) {
        expect(text).toContain("&lt;b&gt;nicht fett&lt;/b&gt;");
        expect(text).not.toContain("<b>nicht fett</b>");
      }
    }
    // Ausgeloggt (und mit Gast-Cookie ohne Sitzung zählt es nicht): /login hat Name und Akzent, nie den Hinweis
    for (const rsc of [false, true]) for (const pfad of ["/login", "/login/fertig"]) {
      const { text } = await hole(APP, pfad, { rsc });
      const wo = `${pfad}${rsc ? " (RSC)" : ""}`;
      expect(text, wo).not.toContain(HINWEIS_UI);
      expect(text, wo).not.toContain(HINWEIS_YAML);
      expect(text, wo).not.toContain("nicht fett");
      expect(text, wo).not.toContain(AKZENT);
      if (!rsc && pfad === "/login") istDrin(text, [NEU_NAME, `--accent:${AKZENT_NEU}`], wo);
    }
    expect((await hole(APP, "/login")).text).not.toContain(NAME);
    // Akzent zurück auf „keiner“ (ausdrücklich null): auch das foyer.yaml-Blau gilt dann nicht mehr
    await sichere("allgemein", { name: NEU_NAME, akzent: null });
    const { text } = await hole(APP, "/", { c: gast });
    nichtDrin(text, [AKZENT, AKZENT_NEU], "der Startseite ohne Akzent");
  });

  it("Zurücksetzen führt alle Abschnitte auf foyer.yaml zurück; die Zeilen bleiben mit weiterzählender Revision", async () => {
    const gespeichert = dbZeilen(dbPfad).filter((z) => z.wert !== null).map((z) => z.abschnitt);
    expect(gespeichert.sort()).toEqual(["allgemein", "bibliotheken", "hinweise", "sammlungen"]);
    for (const a of gespeichert) {
      const rev = aktuelleRev(a);
      expect((await zuruecksetzen(a, rev)).ergebnis, a).toEqual({ ok: true, rev: rev + 1 });
    }
    for (const z of dbZeilen(dbPfad)) expect(z, z.abschnitt).toMatchObject({ wert: null });
    await nurStandard("dem Zustand nach dem Zurücksetzen");
    const text = await gastSeiten();
    istDrin(text, [TITEL.beliebtVierK, SAMMLUNG.vierK, `--accent:${AKZENT}`], "dem Zustand nach dem Zurücksetzen");
    expect(await live()).toContain(TITEL.stream);
    for (const rk of [711, 712, 714, 715, 800, 801, 804]) expect(await bild(`/img/${rk}/poster`), `Bild ${rk}`).toBe(200);
    for (const rk of [803, 717]) expect(await bild(`/img/${rk}/poster`), `Bild ${rk}`).toBe(404);
    expect((await hole(APP, "/login")).text).toContain(NAME);
    expect((await hole(APP, "/login")).text).toContain(`--accent:${AKZENT}`);
    // Zurücksetzen eines Abschnitts, der nie gespeichert wurde, ist ein Nichtstun
    expect((await zuruecksetzen("zuletzt", 0)).ergebnis).toEqual({ ok: true, rev: 0 });
  });

  // ---- 4. Fail closed ---------------------------------------------------------------------------------------------------------------------

  it("ungültige oder zu große Zeile `bibliotheken` in der Datenbank: der Gast sieht keine Bibliothek und keinen Titel, Bilder 404; der Owner kommt auf die Seite und setzt zurück", async () => {
    const BIB = ["Filme - 4K", TITEL.sichtbar, TITEL.vierK, TITEL.beliebtSichtbar, TITEL.beliebtVierK, TITEL.stream, SAMMLUNG.alpha, SAMMLUNG.vierK];
    for (const [was, wert] of [["kaputtes JSON", "{kaputt"], ["falsche Form", JSON.stringify({ name: "Filme" })], ["zu groß (über 64 KiB)", JSON.stringify(Array.from({ length: 800 }, (_, i) => ({ name: `Bibliothek ${"x".repeat(80)} ${i}`, ausblenden: false })))]] as const) {
      dbSchreibe(dbPfad, "bibliotheken", wert);
      const text = await gastSeiten();
      nichtDrin(text, [...BIB, "/img/711/", "/img/712/", "/img/714/"], `den Seiten des Gasts bei „${was}“`);
      nichtDrin(await live(), [TITEL.stream, "/img/715/", ...BIB], `/api/live bei „${was}“`);
      for (const rk of [711, 712, 714, 715, 718]) expect(await bild(`/img/${rk}/poster`), `Bild ${rk} bei „${was}“`).toBe(404);
      // Der Owner erreicht die Einstellungen weiterhin (sonst gäbe es keinen Weg zurück)
      for (const rsc of [false, true]) expect((await hole(APP, "/admin/einstellungen", { c: owner, rsc })).status, `Einstellungsseite bei „${was}“`).toBe(200);
      expect((await hole(APP, "/", { c: owner })).status).toBe(200);
    }
    const rev = aktuelleRev("bibliotheken");
    expect((await zuruecksetzen("bibliotheken", rev)).ergebnis).toEqual({ ok: true, rev: rev + 1 });
    await nurStandard("dem Zustand nach dem Zurücksetzen der kaputten Zeile");
    expect(await bild("/img/711/poster")).toBe(200);
  });

  it("ungültige oder zu große Zeile `sammlungen`: keine Sammlung beim Gast, deren Poster 404, Bibliotheken und Titel bleiben; nach dem Zurücksetzen normal", async () => {
    const SAMML = [SAMMLUNG.alpha, SAMMLUNG.beta, SAMMLUNG.gamma, SAMMLUNG.vierK, "/img/800/", "/img/801/", "/img/802/", "/img/804/"];
    for (const [was, wert] of [["kaputtes JSON", "[nicht"], ["falsche Form", JSON.stringify({ ausblenden: "alle" })], ["zu groß (über 64 KiB)", JSON.stringify({ ausblenden: Array.from({ length: 400 }, (_, i) => `${"x".repeat(190)}${i}`), oben: [] })]] as const) {
      dbSchreibe(dbPfad, "sammlungen", wert);
      const text = await gastSeiten();
      nichtDrin(text, SAMML, `den Seiten des Gasts bei „${was}“`);
      istDrin(text, [TITEL.sichtbar, "Filme - 4K"], `den Seiten des Gasts bei „${was}“`);
      for (const rk of [800, 801, 802, 804]) expect(await bild(`/img/${rk}/poster`), `Sammlung ${rk} bei „${was}“`).toBe(404);
      expect(await bild("/img/711/poster"), `Titel bei „${was}“`).toBe(200);
      expect((await hole(APP, "/admin/einstellungen", { c: owner })).status, `Einstellungsseite bei „${was}“`).toBe(200);
    }
    const rev = aktuelleRev("sammlungen");
    expect((await zuruecksetzen("sammlungen", rev)).ergebnis).toEqual({ ok: true, rev: rev + 1 });
    await nurStandard("dem Zustand nach dem Zurücksetzen der kaputten Zeile");
    expect(await bild("/img/800/poster")).toBe(200);
    expect(await bild("/img/803/poster")).toBe(404);
  });

  // ---- 5. FOYER_SETTINGS_UI=false (zweite Instanz auf derselben Datenbank) ------------------------------------------------------------------

  it("FOYER_SETTINGS_UI=false: Schreiben und Zurücksetzen `gesperrt`, die vorher gespeicherte Einstellung gilt weiter", async () => {
    const GESPEICHERT = "Gespeichertes Haus";
    await sichere("allgemein", { name: GESPEICHERT });
    await sichere("sammlungen", { ausblenden: [SAMMLUNG.alpha], oben: [] });
    expect(await gastSeiten()).not.toContain(SAMMLUNG.alpha);
    // Die erste Instanz endet; die zweite liest dieselbe Datenbank mit gesperrtem Schreiben (Aktions-IDs sind dieselben, es ist derselbe Build)
    await beende(app);
    let gesperrt: { basis: string; prozess: ChildProcess } | undefined;
    try {
      gesperrt = await starteApp({ PLEX_URL, TAUTULLI_URL, FOYER_CONFIG: schreibeKonfig(), FOYER_DB_PATH: dbPfad, FOYER_SETTINGS_UI: "false" });
      const B = gesperrt.basis;
      const vorher = dbZeilen(dbPfad);
      for (const [was, r] of [
        ["speichern", await aktion(B, SPEICHERE, ["allgemein", aktuelleRev("allgemein"), { name: "Neuer Versuch" }], { cookie: owner })],
        ["Bibliotheken speichern", await aktion(B, SPEICHERE, ["bibliotheken", 0, [{ name: "Filme", standard: true, ausblenden: true }]], { cookie: owner })],
        ["zurücksetzen", await aktion(B, ZURUECK, ["allgemein", aktuelleRev("allgemein")], { cookie: owner })],
        ["zurücksetzen (Sammlungen)", await aktion(B, ZURUECK, ["sammlungen", aktuelleRev("sammlungen")], { cookie: owner })],
      ] as const) expect(r.ergebnis, `${was}: ${r.status} ${r.text.slice(0, 200)}`).toEqual({ ok: false, grund: "gesperrt" });
      expect(dbZeilen(dbPfad)).toEqual(vorher);
      // Die gespeicherte Einstellung gilt weiter, auch mit gesperrtem Schreiben (sonst würde Ausgeblendetes sichtbar)
      for (const rsc of [false, true]) {
        const t = (await hole(B, "/sammlungen", { c: gast, rsc })).text;
        nichtDrin(t, [SAMMLUNG.alpha, "/img/800/"], `/sammlungen bei gesperrtem Schreiben${rsc ? " (RSC)" : ""}`);
        istDrin(t, [SAMMLUNG.beta], `/sammlungen bei gesperrtem Schreiben${rsc ? " (RSC)" : ""}`);
      }
      const start = (await hole(B, "/", { c: gast })).text;
      istDrin(start, [GESPEICHERT], "der Startseite bei gesperrtem Schreiben");
      nichtDrin(start, ["Neuer Versuch"], "der Startseite bei gesperrtem Schreiben");
      expect((await fetch(`${B}/img/800/poster`, { headers: { cookie: gast } })).status).toBe(404);
      // Die Seite bleibt für den Owner lesbar, für den Gast 404
      expect((await hole(B, "/admin/einstellungen", { c: owner })).status).toBe(200);
      expect((await hole(B, "/admin/einstellungen", { c: gast })).status).toBe(404);
    } finally {
      await beende(gesperrt?.prozess);
    }
  });
});

// --- Eigene Instanz: Rate-Limit -----------------------------------------------------------------------------------------------------------

/**
 * Das Limit (30 je Minute und Owner, ein gemeinsames für alle Einstellungsaktionen) gehört dem Owner, nicht der IP: eine eigene Instanz
 * mit frischem Zähler macht den Fall unabhängig von den Aufrufen oben. Die Aufrufe laufen gleichzeitig, damit die Nachfüllrate (0,5 je
 * Sekunde) das Ergebnis nicht verwischt; mit veralteter Revision verbrauchen sie ein Limit, ändern aber nichts.
 */
describe("Einstellungen: Rate-Limit", () => {
  let APP: string;
  let app: ChildProcess;
  let dbPfad: string;
  let SPEICHERE: string;
  let ZURUECK: string;

  beforeAll(async () => {
    await starteSchein();
    ({ basis: APP, prozess: app, dbPfad } = await starteApp({ PLEX_URL, TAUTULLI_URL, FOYER_CONFIG: schreibeKonfig() }));
    SPEICHERE = aktionsId("speichere");
    ZURUECK = aktionsId("setzeZurueck");
  });
  afterAll(async () => {
    await beende(app);
    plexTv?.close();
    plex?.close();
    tautulli?.close();
  });

  it("der 31. Aufruf in einer Minute ist `limit`; ein Gast verbraucht das Limit des Owners nicht; Speichern und Zurücksetzen teilen es", async () => {
    const speichern = (c: string) => aktion(APP, SPEICHERE, ["zuletzt", 99, { modus: "bibliotheken" }], { cookie: c });
    const zurueck = (c: string) => aktion(APP, ZURUECK, ["zuletzt", 99], { cookie: c });
    // 40 Aufrufe eines Gasts scheitern an der Sitzung, noch vor dem Limit
    const vonGast = await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? speichern : zurueck)(cookie(GAST))));
    expect(vonGast.every((r) => r.ergebnis?.grund === "gesperrt")).toBe(true);
    const start = Date.now();
    const erster = await speichern(cookie(OWNER));
    expect(erster.ergebnis, "erster Aufruf des Owners nach den Gast-Aufrufen").toEqual({ ok: false, grund: "konflikt" });
    // 40 gleichzeitige Aufrufe des Owners, halb Speichern, halb Zurücksetzen (veraltete Revision: sie verbrauchen ein Limit, ändern nichts)
    const alle = await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? speichern : zurueck)(cookie(OWNER))));
    const sekunden = (Date.now() - start) / 1000;
    const gruende = alle.map((r) => r.ergebnis?.grund);
    const konflikte = gruende.filter((g) => g === "konflikt").length;
    const limits = gruende.filter((g) => g === "limit").length;
    expect(konflikte + limits, `Antworten: ${gruende.join(",")}`).toBe(40);
    // Eimer mit 30 und 0,5 Nachfüllung je Sekunde; der erste Aufruf oben zählt mit
    const hoechstens = 30 + Math.ceil(sekunden * 0.5);
    expect(1 + konflikte, `Aufrufe, die das Limit passierten (höchstens ${hoechstens} in ${sekunden.toFixed(1)} s)`).toBeLessThanOrEqual(hoechstens);
    expect(limits).toBeGreaterThanOrEqual(41 - hoechstens);
    expect(limits).toBeGreaterThan(0);
    expect(dbZeilen(dbPfad)).toEqual([]);
  });
});

/** Beobachtung und Eingriffe der `alleStreams`-Fälle (gemeinsam für beide Instanzen); `i` liefert Adresse, Datenbank und Aktions-IDs der laufenden Instanz */
function liveWerkzeug(i: () => { APP: string; dbPfad: string; SPEICHERE: string; ZURUECK: string }) {
  const LIVE_SEITEN = ["/", "/bibliothek", "/statistik"];
const liveAntwort = async () => {
  const { APP } = i();
  const res = await fetch(`${APP}/api/live`, { headers: { cookie: cookie(GAST) } });
  expect(res.status).toBe(200);
  const text = await res.text();
  return { text, titel: ((JSON.parse(text) as { streams: { titel: string }[] } | null)?.streams ?? []).map((x) => x.titel).sort() };
};
const bild = async (pfad: string, ifNoneMatch?: string) => (await fetch(i().APP + pfad, { headers: { cookie: cookie(GAST), ...(ifNoneMatch ? { "if-none-match": ifNoneMatch } : {}) } })).status;
const seiten = async () => {
  const teile: string[] = [];
  for (const pfad of LIVE_SEITEN) for (const rsc of [false, true]) {
    const { status, text } = await hole(i().APP, pfad, { c: cookie(GAST), rsc });
    expect(status, `${pfad}${rsc ? " (RSC)" : ""}`).toBe(200);
    teile.push(text);
  }
  return teile.join("\n");
};
const ok = async (a: Promise<Aktionsantwort>, was: string) => {
  const r = await a;
  expect(r.ergebnis, `${was}: ${r.status} ${r.text.slice(0, 200)}`).toMatchObject({ ok: true });
};
const setzeBibliotheken = (ausgeblendet: string[]) => ok(aktion(i().APP, i().SPEICHERE, ["bibliotheken", revVon(i().dbPfad, "bibliotheken"), [
  { name: "Filme", standard: true }, { name: "Serien", standard: true },
  { name: "Filme - 4K", merkmale: ["4k"], ausblenden: ausgeblendet.includes("Filme - 4K") }, { name: "Konzerte", ausblenden: ausgeblendet.includes("Konzerte") },
]], { cookie: cookie(OWNER) }), `Bibliotheken speichern (ausgeblendet: ${ausgeblendet.join(", ") || "keine"})`);
const zuruecksetzen = () => ok(aktion(i().APP, i().ZURUECK, ["bibliotheken", revVon(i().dbPfad, "bibliotheken")], { cookie: cookie(OWNER) }), "Bibliotheken zurücksetzen");
/** Poster und Hintergrund des laufenden Titels (alle Breiten, die der Client holt) */
const bilder = (rk: number) => [`/img/${rk}/poster`, `/img/${rk}/poster?w=300`, `/img/${rk}/art?w=1280`, `/img/${rk}/art`];
  return { liveAntwort, bild, seiten, setzeBibliotheken, zuruecksetzen, bilder };
}

// --- Eigene Instanz: live.alleStreams: true -------------------------------------------------------------------------------------------------

/**
 * Mit `live.alleStreams: true` zeigt „Gerade läuft“ alle Streams des Servers, und der Bild-Proxy gibt die Bilder laufender Titel über die
 * Live-Freigabe frei (docs/security-design.md): auch für Titel aus Bibliotheken, die die Person nicht geteilt bekommt. Ausblenden schlägt
 * das, und eine ungültige gespeicherte Bibliotheksliste sperrt alles (fail closed). Streams: 715 aus „Filme - 4K“ (geteilt) und 717 aus
 * „Konzerte“ (nicht geteilt), beide von fremden Personen, deren Namen, Geräte und Adressen nirgends stehen dürfen.
 */
describe("Einstellungen: live.alleStreams gegen die gebaute App", () => {
  let APP: string;
  let app: ChildProcess;
  let dbPfad: string;
  let SPEICHERE: string;
  let ZURUECK: string;
  const gast = cookie(GAST);
  const owner = cookie(OWNER);
  const PERSONEN = ["Fremde Person Zett", "Andere Person Yps", "Gerät Zett", "Gerät Yps Küche", "203.0.113.", "4711.0815."];
  /** Die beiden laufenden Titel mit ratingKey und Bibliothek-Name (der Gast hat nur 4K) */
  const STREAMS = [{ titel: TITEL.stream, rk: 715, bib: "Filme - 4K" }, { titel: TITEL.stream7, rk: 717, bib: "Konzerte" }];

  beforeAll(async () => {
    await starteSchein();
    ({ basis: APP, prozess: app, dbPfad } = await starteApp({ PLEX_URL, TAUTULLI_URL, FOYER_CONFIG: schreibeKonfig("live:\n  alleStreams: true\n") }));
    SPEICHERE = aktionsId("speichere");
    ZURUECK = aktionsId("setzeZurueck");
  });
  afterAll(async () => {
    await beende(app);
    plexTv?.close();
    plex?.close();
    tautulli?.close();
  });

  const { liveAntwort, bild, seiten, setzeBibliotheken, zuruecksetzen, bilder } = liveWerkzeug(() => ({ APP, dbPfad, SPEICHERE, ZURUECK }));

  /** Ausgangslage: beide Streams mit Titel und Poster, nie Person, Gerät, Adresse oder Version */
  const ausgangslage = async (wo: string) => {
    const l = await liveAntwort();
    expect(l.titel, `/api/live ${wo}`).toEqual([TITEL.stream, TITEL.stream7].sort());
    istDrin(l.text, ["/img/715/poster", "/img/717/poster"], `/api/live ${wo}`);
    nichtDrin(l.text, PERSONEN, `/api/live ${wo}`);
    for (const rk of [715, 717]) for (const pfad of bilder(rk)) expect(await bild(pfad), `${pfad} ${wo}`).toBe(200);
    nichtDrin(await seiten(), PERSONEN, `den Seiten ${wo}`);
  };

  it("Ausgangslage: beide Streams, auch der aus der nicht geteilten Bibliothek, mit Poster über die Live-Freigabe, nie Personen oder Geräte", async () => {
    await ausgangslage("mit alleStreams");
    // Die Sonderfreigabe gilt nur für laufende Titel: 719 liegt in „Konzerte“ (nicht geteilt), läuft aber nicht und bleibt trotz alleStreams 404;
    // 717 aus derselben Bibliothek läuft und ist 200 (siehe oben). Der Titel steht auch in keiner Seite und in keiner Live-Antwort.
    for (const pfad of [...bilder(719), "/img/719/art?w=600"]) expect(await bild(pfad), `${pfad} (läuft nicht)`).toBe(404);
    nichtDrin((await liveAntwort()).text + (await seiten()), [TITEL.nichtLaufend, "/img/719/"], "Live-Antwort und Seiten");
    // ein nicht laufender Titel der geteilten Bibliothek bleibt über die normale Prüfung erreichbar
    expect(await bild("/img/712/poster"), "geteilte Bibliothek, Titel läuft nicht").toBe(200);
    expect(dbZeilen(dbPfad)).toEqual([]);
  });

  for (const [ausgeblendet, bleibt] of [["Konzerte", STREAMS[0]], ["Filme - 4K", STREAMS[1]]] as const) {
    it(`Owner blendet „${ausgeblendet}“ aus: der Stream daraus ist beim Gast sofort weg (Seiten, /api/live, Bilder auch mit altem ETag); der andere läuft weiter`, async () => {
      const weg = STREAMS.find((x) => x.bib === ausgeblendet)!;
      // ETags des Titels, solange er noch freigegeben ist
      const etags = new Map<string, string>();
      for (const pfad of bilder(weg.rk)) {
        const res = await fetch(APP + pfad, { headers: { cookie: gast } });
        expect(res.status, `${pfad} vorher`).toBe(200);
        etags.set(pfad, res.headers.get("etag")!);
        expect(await bild(pfad, etags.get(pfad)), `${pfad} vorher mit ETag`).toBe(304);
      }
      await setzeBibliotheken([ausgeblendet]);
      // Jetzt, ohne zu warten: neue Anfragen des Gasts
      const l = await liveAntwort();
      expect(l.titel, "/api/live nach dem Ausblenden").toEqual([bleibt.titel]);
      nichtDrin(l.text, [weg.titel, `/img/${weg.rk}/`, ...PERSONEN], "/api/live nach dem Ausblenden");
      nichtDrin(await seiten(), [weg.titel, `/img/${weg.rk}/`, ausgeblendet === "Konzerte" ? "Konzerte" : "Filme - 4K", ...PERSONEN], "den Seiten nach dem Ausblenden");
      for (const pfad of bilder(weg.rk)) {
        expect(await bild(pfad), `${pfad} nach dem Ausblenden`).toBe(404);
        expect(await bild(pfad, etags.get(pfad)), `${pfad} mit dem zuvor gültigen ETag`).toBe(404);
      }
      // Der andere Stream und seine Bilder laufen weiter (sonst wäre die App nur kaputt)
      for (const pfad of bilder(bleibt.rk)) expect(await bild(pfad), `${pfad} (läuft weiter)`).toBe(200);
      await zuruecksetzen();
      await ausgangslage(`nach dem Zurücksetzen von „${ausgeblendet}“`);
    });
  }

  it("beide Bibliotheken ausgeblendet: /api/live leer, alle Live-Bilder 404", async () => {
    await setzeBibliotheken(["Konzerte", "Filme - 4K"]);
    const l = await liveAntwort();
    expect(l.titel).toEqual([]);
    nichtDrin(l.text, [TITEL.stream, TITEL.stream7, "/img/715/", "/img/717/", ...PERSONEN], "/api/live");
    for (const rk of [715, 717]) for (const pfad of bilder(rk)) expect(await bild(pfad), pfad).toBe(404);
    await zuruecksetzen();
    await ausgangslage("nach dem Zurücksetzen");
  });

  it("ungültige oder zu große Zeile `bibliotheken`: /api/live leer, alle Live-Bilder 404 (fail closed); nach dem Zurücksetzen wie in der Ausgangslage", async () => {
    for (const [was, wert] of [["kaputtes JSON", "{kaputt"], ["falsche Form", JSON.stringify({ name: "Filme" })], ["zu groß (über 64 KiB)", JSON.stringify(Array.from({ length: 800 }, (_, i) => ({ name: `Bibliothek ${"x".repeat(80)} ${i}`, ausblenden: false })))]] as const) {
      dbSchreibe(dbPfad, "bibliotheken", wert);
      const l = await liveAntwort();
      expect(l.titel, `/api/live bei „${was}“`).toEqual([]);
      nichtDrin(l.text, [TITEL.stream, TITEL.stream7, "/img/715/", "/img/717/", ...PERSONEN], `/api/live bei „${was}“`);
      nichtDrin(await seiten(), [TITEL.stream, TITEL.stream7, "/img/715/", "/img/717/", ...PERSONEN], `den Seiten bei „${was}“`);
      for (const rk of [715, 717]) for (const pfad of bilder(rk)) expect(await bild(pfad), `${pfad} bei „${was}“`).toBe(404);
      // der Owner kommt weiter auf die Einstellungen und setzt zurück
      expect((await hole(APP, "/admin/einstellungen", { c: owner })).status, `Einstellungsseite bei „${was}“`).toBe(200);
    }
    await zuruecksetzen();
    await ausgangslage("nach dem Zurücksetzen der kaputten Zeile");
  });
});

// --- Streams ohne zuordenbare oder mit veralteter Bibliothek (alleStreams) ----------------------------------------------------------------------

/**
 * Tautulli nennt die Bibliothek eines laufenden Titels (`section_id`); fehlt sie oder ist sie veraltet, kennt nur Plex die richtige. Mit
 * `live.alleStreams: true` darf so ein Stream keinen Weg um das Ausblenden bieten (docs/security-design.md):
 * - 720 liegt laut Plex in „Konzerte“, Tautulli meldet keine `section_id`;
 * - 721 liegt laut Plex in „Konzerte“, Tautulli meldet die sichtbare Bibliothek 1 (veraltet).
 */
describe("Einstellungen: alleStreams, Streams ohne oder mit veralteter Bibliothek", () => {
  let APP: string;
  let app: ChildProcess;
  let dbPfad: string;
  let SPEICHERE: string;
  let ZURUECK: string;
  const gast = cookie(GAST);
  const { liveAntwort, bild, seiten, setzeBibliotheken, zuruecksetzen, bilder } = liveWerkzeug(() => ({ APP, dbPfad, SPEICHERE, ZURUECK }));
  const PERSONEN = ["Dritte Person Xi", "Vierte Person Omikron", "Gerät Xi", "Gerät Omikron", "203.0.113.", "4711.0815."];

  beforeAll(async () => {
    const basis = { media_type: "movie", year: 2026, state: "playing", view_offset: 60_000, duration: 6_000_000, progress_percent: 1, location: "lan", container: "mkv", stream_container: "mkv", transcode_decision: "direct play", video_decision: "direct play", audio_decision: "direct play", video_full_resolution: "1080p", stream_video_full_resolution: "1080p", product: "Plex for Roku", platform: "Roku", product_version: "4711.0815.3", ip_address: "203.0.113.99" };
    // 720 ohne `section_id` (Feld fehlt), 721 mit veralteter `section_id` 1
    EXTRA_STROEME = [
      { ...basis, user_id: 4245, friendly_name: "Dritte Person Xi", title: TITEL.ohneBib, full_title: TITEL.ohneBib, rating_key: 720, player: "Gerät Xi" },
      { ...basis, user_id: 4246, friendly_name: "Vierte Person Omikron", title: TITEL.veraltet, full_title: TITEL.veraltet, rating_key: 721, section_id: 1, library_name: "Filme", player: "Gerät Omikron" },
    ];
    await starteSchein();
    ({ basis: APP, prozess: app, dbPfad } = await starteApp({ PLEX_URL, TAUTULLI_URL, FOYER_CONFIG: schreibeKonfig("live:\n  alleStreams: true\n") }));
    SPEICHERE = aktionsId("speichere");
    ZURUECK = aktionsId("setzeZurueck");
  });
  afterAll(async () => {
    EXTRA_STROEME = [];
    await beende(app);
    plexTv?.close();
    plex?.close();
    tautulli?.close();
  });

  /** ETags aller Bildvarianten, solange sie noch 200 sind */
  const etagsVon = async (rk: number) => {
    const etags = new Map<string, string>();
    for (const pfad of bilder(rk)) {
      const res = await fetch(APP + pfad, { headers: { cookie: gast } });
      expect(res.status, `${pfad} vorher`).toBe(200);
      etags.set(pfad, res.headers.get("etag")!);
      expect(await bild(pfad, etags.get(pfad)), `${pfad} vorher mit ETag`).toBe(304);
    }
    return etags;
  };
  const alle404 = async (rk: number, etags: Map<string, string>, wo: string) => {
    for (const pfad of bilder(rk)) {
      expect(await bild(pfad), `${pfad} ${wo}`).toBe(404);
      expect(await bild(pfad, etags.get(pfad)), `${pfad} ${wo}, mit dem zuvor gültigen ETag`).toBe(404);
    }
  };

  it("Ausgangslage, nichts ausgeblendet: beide Streams erscheinen mit Poster (wie bisher), nie Person oder Gerät", async () => {
    const l = await liveAntwort();
    expect(l.titel).toEqual(expect.arrayContaining([TITEL.ohneBib, TITEL.veraltet]));
    istDrin(l.text, ["/img/720/poster", "/img/721/poster"], "/api/live");
    nichtDrin(l.text, PERSONEN, "/api/live");
    for (const rk of [720, 721]) for (const pfad of bilder(rk)) expect(await bild(pfad), pfad).toBe(200);
    nichtDrin(await seiten(), PERSONEN, "den Seiten");
  });

  it("Stream ohne section_id: sobald der Owner „Konzerte“ (seine Bibliothek laut Plex) ausblendet, ist er beim Gast weg, Bilder 404 auch mit altem ETag", async () => {
    const etags = await etagsVon(720);
    await setzeBibliotheken(["Konzerte"]);
    const l = await liveAntwort();
    expect(l.titel, "/api/live nach dem Ausblenden").not.toContain(TITEL.ohneBib);
    nichtDrin(l.text, [TITEL.ohneBib, "/img/720/", ...PERSONEN], "/api/live nach dem Ausblenden");
    nichtDrin(await seiten(), [TITEL.ohneBib, "/img/720/", ...PERSONEN], "den Seiten nach dem Ausblenden");
    await alle404(720, etags, "nach dem Ausblenden");
    await zuruecksetzen();
    expect((await liveAntwort()).titel, "nach dem Zurücksetzen").toContain(TITEL.ohneBib);
    expect(await bild("/img/720/poster"), "nach dem Zurücksetzen").toBe(200);
  });

  it("Stream ohne section_id: auch das Ausblenden einer anderen Bibliothek nimmt ihn weg (er lässt sich keiner Bibliothek zuordnen)", async () => {
    const etags = await etagsVon(720);
    await setzeBibliotheken(["Filme - 4K"]);
    expect((await liveAntwort()).titel).not.toContain(TITEL.ohneBib);
    nichtDrin(await seiten(), [TITEL.ohneBib, "/img/720/"], "den Seiten");
    await alle404(720, etags, "bei ausgeblendeter anderer Bibliothek");
    await zuruecksetzen();
  });

  /**
   * Beobachtung (kein Prüfstein): Tautulli nennt die Bibliothek 1, Plex sagt „Konzerte“. Der Bild-Proxy hält sich an Plex und liefert nichts
   * mehr; ob der Titel in `/api/live` stehen bleibt, hängt an der Angabe von Tautulli. Der Test meldet, was tatsächlich passiert.
   */
  it("Stream mit veralteter section_id: Bilder 404 über den Proxy (maßgeblich ist die Bibliothek aus Plex), auch mit altem ETag", async () => {
    const etags = await etagsVon(721);
    await setzeBibliotheken(["Konzerte"]);
    await alle404(721, etags, "nach dem Ausblenden der Plex-Bibliothek");
    const l = await liveAntwort();
    console.info(`[beobachtung] veraltete section_id: Titel in /api/live nach dem Ausblenden: ${l.titel.includes(TITEL.veraltet) ? "ja (Tautulli meldet Bibliothek 1)" : "nein"}; Poster-Adresse darin: ${l.text.includes("/img/721/")}`);
    nichtDrin(l.text, PERSONEN, "/api/live");
    const text = await seiten();
    console.info(`[beobachtung] veraltete section_id: Titel auf den Seiten: ${text.includes(TITEL.veraltet)}; Poster-Adresse auf den Seiten: ${text.includes("/img/721/")}`);
    nichtDrin(text, PERSONEN, "den Seiten");
    await zuruecksetzen();
    expect(await bild("/img/721/poster"), "nach dem Zurücksetzen").toBe(200);
  });
});

afterAll(raeumeAuf);
