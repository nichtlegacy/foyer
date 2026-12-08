import type { ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HILFE, hilfe } from "@/content/hilfe";
import { GERAETE } from "@/lib/geraete";
import { jsonAntwort, koerper, lausche, leak, png, raeumeAuf, starteApp, TESTORDNER } from "./leak-helfer";
import { erzeugeSession, SESSION_TTL_S } from "./sitzung";

/**
 * Kein Zugangsdaten-Wert im gerenderten HTML und im Client-Bundle (docs/architecture.md → Tests).
 * Voraussetzung: `npm run build:leak` (Build mit den Dummy-Werten aus scripts/leak-env.sh). Der Test startet den Build
 * mit denselben Werten, ruft die Seiten ausgeloggt und angemeldet ab und sucht nach den Werten.
 */
const WERTE = ["PLEX_TOKEN", "TAUTULLI_KEY", "SEERR_KEY", "FOYER_SESSION_SECRET"].map((k) => [k, process.env[k]] as const);
let BASIS: string;
// Unabhängig von der Proxy-Implementierung: neue Inhaltsdateien sind automatisch Teil der Sperrprüfung.
const LOGIN_SEITEN = ["/login", "/login/fertig"];
const OEFFENTLICHE_DATEIEN = ["/marken/plex.svg", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"];
const OFFENE_HANDLER = ["/api/auth/pin", "/api/auth/pruefen", "/api/auth/logout", "/api/health"];
/** Verwaltung: nur der Owner, alle anderen Angemeldeten bekommen 404 */
const NUR_OWNER = ["/admin", "/admin/einstellungen"];
const SEITEN = ["/", "/login", "/login/fertig", "/geraete", "/geraete/samsung", "/bibliothek", "/sammlungen", "/hilfe", ...NUR_OWNER, "/statistik"];

/**
 * Schein-Plex nur mit den Bibliotheken (`/library/sections`): Die Website kennt Namen, Art und Merkmale nur aus Plex und foyer.yaml,
 * ohne Plex-Antwort ist nichts sichtbar. IDs wie in den Freigaben der Schein-plex.tv unten.
 */
const SEKTIONEN = [
  { key: 1, title: "Filme", type: "movie" },
  { key: 2, title: "Serien", type: "show" },
  { key: 3, title: "Dokumentationen", type: "movie" },
  { key: 5, title: "Filme - 4K", type: "movie" },
  { key: 7, title: "Konzerte", type: "movie" },
  { key: 11, title: "Filme - Archiv", type: "movie" },
  { key: 12, title: "Serien - Archiv", type: "show" },
  { key: 13, title: "Heimvideos", type: "movie" },
  { key: 16, title: "Anime - Archiv", type: "show" },
];
/** Die Angaben dazu wie in einer foyer.yaml: Texte, Standard, Merkmale, Ausgeblendetes */
const YAML_BIBLIOTHEKEN = `bibliotheken:
  - { name: Filme, text: "Alles, was du dir wünschst.", standard: true, bis: 1080 }
  - { name: Serien, text: "Alles, was du dir wünschst. Neue Folgen kommen von selbst dazu.", standard: true, bis: 1080 }
  - { name: Dokumentationen, text: "Dokumentarfilme.", standard: true, bis: 1080 }
  - { name: Filme - 4K, text: "Ausgewählte Filme in 4K.", bis: 2160, qualitaet: "2160p, teils Remux", merkmale: [4k] }
  - { name: Filme - Archiv, text: "Eine experimentelle Bibliothek mit sehr vielen Filmen.", bis: 2160, merkmale: [experimentell] }
  - { name: Serien - Archiv, text: "Eine experimentelle Bibliothek mit sehr vielen Serien.", bis: 2160, merkmale: [experimentell] }
  - { name: Anime - Archiv, text: "Alles rund um Anime.", merkmale: [anime, experimentell] }
  - { name: Konzerte, ausblenden: true }
  - { name: Heimvideos, ausblenden: true }
`;
/**
 * Eigene, öffentliche Adressen der Instanz aus foyer.yaml (Plex Web, Seerr, Statusseite). Sie unterscheiden sich von den internen
 * Adressen in scripts/leak-env.sh; ausgeloggt (`/login`) darf keine davon im HTML oder im RSC-Strom stehen.
 */
const ADRESSEN = { plex: "plex.leak.example.com", seerr: "requests.leak.example.com", status: "status.leak.example.com" };
const ADRESSEN_MUSTER = new RegExp(Object.values(ADRESSEN).map((a) => a.replaceAll(".", "\\.")).join("|"));
/** Seerr und Kuma aus foyer.yaml (die Zugänge stehen in scripts/leak-env.sh); die Variante ohne beide (unten) lässt das weg */
const YAML_DIENSTE = `plexWebUrl: https://${ADRESSEN.plex}/web/index.html
seerr:
  url: https://${ADRESSEN.seerr}
  ordner: { /data/Filme: Filme, /data/Serien: Serien }
  standard: { filme: Filme, serien: Serien }
kuma:
  statusseite: https://${ADRESSEN.status}
  dienste:
    - { id: 1, name: Plex, beschreibung: Filme und Serien, url: "https://app.plex.tv", zeichen: plex }
`;
/** Hinweise und Akzent des Betreibers (foyer.yaml): nur für Angemeldete, nie auf `/login`; `<b>` muss als Text ankommen */
const HINWEISE = { start: "HINWEIS-START-7a1", bibliothek: "HINWEIS-BIBLIOTHEK-7a1", wuensche: "HINWEIS-WUENSCHE-7a1", hilfe: "HINWEIS-HILFE-7a1 <b>nicht fett</b>" };
const YAML_BETREIBER = `akzent: "#3a86ff"
hinweise:
  start: ${HINWEISE.start}
  bibliothek: ${HINWEISE.bibliothek}
  wuensche: "${HINWEISE.wuensche}\\n\\nZweiter Absatz"
  hilfe: "${HINWEISE.hilfe}"
`;
const HINWEIS_MUSTER = /HINWEIS-(START|BIBLIOTHEK|WUENSCHE|HILFE)-7a1/;
let sektionenPlex: Server | undefined;
let sektionenUrl: string;
async function starteSektionenPlex(): Promise<string> {
  sektionenPlex = createServer((req, res) => {
    const pfad = new URL(req.url!, "http://plex.test").pathname;
    // Einzelne Titel „gibt es“ in Bibliothek 1 (die Statistik prüft, ob ein Titel noch existiert)
    const titel = /^\/library\/metadata\/(\d+)$/.exec(pfad);
    const antwort = pfad === "/library/sections" ? { Directory: SEKTIONEN } : titel ? { librarySectionID: 1, Metadata: [{ ratingKey: titel[1], title: "Titel" }] } : null;
    res.statusCode = antwort ? 200 : 404;
    res.setHeader("content-type", "application/json").end(JSON.stringify(antwort ? { MediaContainer: antwort } : {}));
  });
  return lausche(sektionenPlex);
}

function dateien(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? dateien(p) : [p];
  });
}

let plexTv: Server;
beforeAll(async () => {
  // Schein-plex.tv (PLEX_TV_URL): Owner 1, Testperson 4242 mit den Bibliotheken 1 und 2, Testperson 4243 zusätzlich mit 5 (4K), 11 (Filme - Archiv) und 16 (Anime - Archiv).
  // 4245 hat 1 und 2 mit dem Filter `label!=4K`, 4246 mit einem nicht auswertbaren Filter (Inhaltsfilter-Test).
  // 4244 hat ein gültiges Konto, aber keine Freigabe. Ohne Freigabe-Abgleich gibt es keine Sitzung.
  // Anmeldung: Die PIN legt der Browser an; PIN 77 gehört zu 4242 (Server in den Ressourcen), PIN 78 zu 4244 (Server fehlt in den Ressourcen).
  plexTv = createServer((req, res) => {
    const json = (x: unknown) => res.setHeader("content-type", "application/json").end(JSON.stringify(x));
    const token = req.headers["x-plex-token"];
    if (req.url?.includes("/shared_servers")) return res.end('<MediaContainer><SharedServer userID="4242" allLibraries="0"><Section key="1" shared="1"/><Section key="2" shared="1"/></SharedServer><SharedServer userID="4243" allLibraries="0"><Section key="1" shared="1"/><Section key="2" shared="1"/><Section key="5" shared="1"/><Section key="11" shared="1"/><Section key="16" shared="1"/></SharedServer><SharedServer userID="4245" allLibraries="0" filterMovies="label!=4K" filterTelevision="" filterAll=""><Section key="1" shared="1"/><Section key="2" shared="1"/></SharedServer><SharedServer userID="4246" allLibraries="0" filterMovies="contentRating=G"><Section key="1" shared="1"/><Section key="2" shared="1"/></SharedServer></MediaContainer>');
    if (req.url?.startsWith("/api/v2/user")) return json(token === "NUTZERTOKEN4242" ? { id: 4242, title: "Anna" } : token === "NUTZERTOKEN4244" ? { id: 4244, title: "Ohne" } : { id: 1, username: "owner" });
    if (req.url?.startsWith("/api/v2/resources")) return json(token === "NUTZERTOKEN4242" ? [{ clientIdentifier: process.env.PLEX_MACHINE_ID, provides: "server" }] : [{ clientIdentifier: "anderer", provides: "server" }]);
    if (req.url?.startsWith("/api/v2/pins/77?")) return json({ id: 77, code: "pincode", authToken: "NUTZERTOKEN4242" });
    if (req.url?.startsWith("/api/v2/pins/78?")) return json({ id: 78, code: "pincode", authToken: "NUTZERTOKEN4244" });
    res.statusCode = 404;
    res.end();
  });
  leak.plexTvUrl = await lausche(plexTv);
  expect(WERTE.every(([, v]) => v && v.startsWith("DUMMY")), "Umgebung aus scripts/leak-env.sh fehlt (npm run test:leak benutzen)").toBe(true);
  expect(existsSync(".next/BUILD_ID"), "Build fehlt: npm run build:leak").toBe(true);
  const konfig = join(TESTORDNER, "foyer.yaml");
  writeFileSync(konfig, YAML_DIENSTE + YAML_BETREIBER + YAML_BIBLIOTHEKEN);
  sektionenUrl = await starteSektionenPlex();
  ({ basis: BASIS } = await starteApp({ PLEX_URL: sektionenUrl, FOYER_CONFIG: konfig }));
});
afterAll(async () => {
  await raeumeAuf();
  plexTv?.close();
  sektionenPlex?.close();
});

describe("Zugangsdaten tauchen nirgends im Browser auf", () => {
  it("nicht im Client-Bundle (.next/static)", () => {
    const alle = dateien(".next/static");
    expect(alle.length).toBeGreaterThan(0);
    for (const f of alle) {
      const inhalt = readFileSync(f, "latin1");
      for (const [name, wert] of WERTE) expect(inhalt.includes(wert!), `${name} in ${f}`).toBe(false);
    }
  });

  it("nicht im HTML, ausgeloggt und angemeldet, und nicht in den Antwortköpfen", async () => {
    const cookie = `foyer_session=${erzeugeSession({ p: 4242, n: "Testperson", l: [1, 2] }, process.env.FOYER_SESSION_SECRET!)}`;
    let angemeldet = false;
    for (const mitCookie of [false, true]) {
      for (const seite of SEITEN) {
        const res = await fetch(BASIS + seite, { headers: mitCookie ? { cookie } : {}, redirect: "manual" });
        const text = await res.text();
        const kopf = [...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n");
        for (const [name, wert] of WERTE) {
          expect(text.includes(wert!), `${name} im HTML von ${seite}`).toBe(false);
          expect(kopf.includes(wert!), `${name} im Kopf von ${seite}`).toBe(false);
        }
        expect(text).not.toMatch(/X-Plex-Token|plex\.tv\/users|127\.0\.0\.1:9\b/);
        if (mitCookie && res.status === 200 && text.includes("Abmelden")) angemeldet = true;
      }
    }
    // Beweis, dass die angemeldete Ansicht wirklich gerendert wurde
    expect(angemeldet).toBe(true);
  });

  it("Verwaltung: ausgeloggt Login, mit Freigabe 404, Owner mit HTML ohne Zugangsdaten", async () => {
    const secret = process.env.FOYER_SESSION_SECRET!;
    const cookie = (p: number) => `foyer_session=${erzeugeSession({ p, n: "Test", l: [1, 2] }, secret)}`;
    expect((await fetch(`${BASIS}/admin`, { redirect: "manual" })).status).toBe(307);
    expect((await fetch(`${BASIS}/admin`, { headers: { cookie: cookie(4242) }, redirect: "manual" })).status).toBe(404);
    // Owner 1 laut Schein-plex.tv
    const res = await fetch(`${BASIS}/admin`, { headers: { cookie: cookie(1) }, redirect: "manual" });
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain("<h1>Admin</h1>");
    for (const [name, wert] of WERTE) expect(text.includes(wert!), `${name} im HTML von /admin`).toBe(false);
    expect(text).not.toMatch(/X-Plex-Token|@[\w-]+\.[a-z]{2,}/i);
  });

  it("laufende Streams (/api/live) nur angemeldet", async () => {
    const res = await fetch(`${BASIS}/api/live`);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
  });

  it("Bild-Proxy und Fehlerantworten verraten nichts", async () => {
    for (const pfad of ["/img/1/poster", "/img/avatar/4242", "/img/avatar/1", "/img/1/poster?w=9", "/wunschbild/kTOeFV92c3QHJ3bEkT660P7BcWN.jpg", "/wunschbild/..%2F..%2Fetc"]) {
      const res = await fetch(BASIS + pfad);
      const text = await res.text();
      expect(res.status).toBe(404);
      for (const [, wert] of WERTE) expect(text.includes(wert!)).toBe(false);
    }
  });
});

/**
 * Privatsphäre: Ausgeloggt steht nirgends, welche Bibliotheken es gibt, weder im HTML noch im eingebetteten
 * RSC-Strom (dort steckt auch der Suchindex). Angemeldet erscheint nur, was zu den eigenen Bibliotheken passt.
 */
describe("Hilfe nennt Bibliotheken nur denen, die sie haben", () => {
  const SEITEN_HILFE = ["/", "/login", "/geraete", "/geraete/samsung", "/hilfe", ...HILFE.map((h) => `/hilfe/${h.slug}`)];
  const GEHEIM = [/experimentell/, /erst beim Abspielen geladen/, /Der Server hat 4K-Bibliotheken/, /Filme - 4K/, /Anime/, /Heimvideos/, /Konzerte/, /Dokumentationen/, /Archiv/, /Remux/];
  const cookie = (p: number, l: number[]) => `foyer_session=${erzeugeSession({ p, n: "Test", l }, process.env.FOYER_SESSION_SECRET!)}`;
  // Die Nonce ist zufälliges Base64 und steht auch im RSC-Payload; jeder Fundort wird entfernt, sonst trifft sie mal eines der Muster
  const holen = async (pfad: string, c?: string) => {
    const t = await (await fetch(BASIS + pfad, { headers: c ? { cookie: c } : {} })).text();
    const nonce = /nonce="([^"]+)"/.exec(t)?.[1];
    return nonce ? t.replaceAll(nonce, "") : t;
  };

  it("ausgeloggt: kein Bibliotheksname und kein Hinweistext, auf keiner Hilfe- oder Gerätseite", async () => {
    for (const pfad of SEITEN_HILFE) {
      const text = await holen(pfad);
      for (const re of GEHEIM) expect(text, `${re} ausgeloggt auf ${pfad}`).not.toMatch(re);
    }
  });

  it("ausgeloggt: „Welche Bibliothek wofür“ führt zur Landingpage mit sicherem Rückweg", async () => {
    const res = await fetch(`${BASIS}/hilfe/welche-bibliothek`, { redirect: "manual" });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?next=%2Fhilfe%2Fwelche-bibliothek");
    expect(await res.text()).toBe(new URL(res.headers.get("location")!, BASIS).pathname + new URL(res.headers.get("location")!, BASIS).search);
  });

  it("angemeldet mit Bibliotheken 1 und 2: nur Filme und Serien, nichts Fremdes", async () => {
    const c = cookie(4242, [1, 2]);
    for (const pfad of SEITEN_HILFE) {
      const text = await holen(pfad, c);
      for (const re of GEHEIM) expect(text, `${re} bei 1+2 auf ${pfad}`).not.toMatch(re);
    }
    const text = await holen("/hilfe/welche-bibliothek", c);
    expect(text).toContain("Deine Bibliotheken");
    expect(text).toContain("Neue Folgen kommen von selbst dazu.");
    expect(text).not.toContain("Mit Plex anmelden");
  });

  it("angemeldet mit 1, 2, 5, 11, 16: genau diese Bibliotheken, nicht Serien - Archiv", async () => {
    const c = cookie(4243, [1, 2, 5, 11, 16]);
    const text = await holen("/hilfe/welche-bibliothek", c);
    for (const name of ["Filme - 4K", "Filme - Archiv", "Anime - Archiv"]) expect(text, name).toContain(name);
    expect(text).not.toContain("Serien - Archiv");
    const start = await holen("/hilfe/film-startet-nicht", c);
    // Der Hinweis steht einmal, ohne Bibliotheksnamen
    expect(start).toContain("In Bibliotheken, deren Titel erst beim Abspielen geladen werden, dauert der Start länger.");
    expect(start.match(/<aside class="note">/g)).toHaveLength(1);
    expect(start).not.toMatch(/(Filme|Serien|Anime) - Archiv/);
    expect(await holen("/hilfe/4k-hdr", c)).toContain("Der Server hat 4K-Bibliotheken");
  });
});

/**
 * Statistik „Du“ (docs/statistics.md → Privacy and checks): ausgeloggt kein Inhalt und kein Abruf, angemeldet nur Daten der eigenen Person.
 * Dafür läuft eine zweite Instanz gegen einen Schein-Tautulli, der jede Anfrage mitschreibt und in seinen Antworten Namen
 * anderer Personen und eine Rangliste `top_users` mitliefert. Beides darf nirgends im HTML landen.
 */
describe("Statistik zeigt nur die eigene Person", () => {
  let APP: string;
  const FREMD = "Fremde Person Zett";
  const anfragen: { cmd: string; user_id: string | null }[] = [];
  let tautulli: Server;
  let app: ChildProcess;

  const tage = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400_000).toISOString().slice(0, 10));
  const reihe = (n: number, namen: string[], wert: number) => ({ categories: tage(n), series: namen.map((name) => ({ name, data: tage(n).map(() => wert) })) });
  const zeile = (o: object) => ({ title: "Testtitel", rating_key: 77, section_id: 1, total_plays: 5, total_duration: 3600, friendly_name: FREMD, user: FREMD, ...o });
  const antwort = (cmd: string, p: URLSearchParams): unknown => {
    switch (cmd) {
      case "get_plays_by_date":
        return reihe(Number(p.get("time_range")), ["TV", "Movies"], p.get("y_axis") === "duration" ? 1800 : 1);
      case "get_plays_by_stream_type":
        return reihe(Number(p.get("time_range")), ["Direct Play", "Direct Stream", "Transcode"], 1);
      case "get_home_stats":
        return [
          { stat_id: "top_tv", rows: [zeile({ title: "Eigene Serie" })] },
          { stat_id: "top_movies", rows: [zeile({ title: "Eigener Film", rating_key: 78 })] },
          { stat_id: "top_libraries", rows: [zeile({ section_id: 1, section_type: "movie" })] },
          { stat_id: "top_platforms", rows: [zeile({ platform: "tvOS", title: "" })] },
          { stat_id: "top_users", rows: [zeile({ user_id: 4243, total_plays: 9999 })] },
        ];
      case "get_history":
        return { data: [{ started: Math.floor(Date.now() / 1000) - 3600, duration: 1800, media_type: "episode", rating_key: 5, grandparent_rating_key: 4, title: "Folge", grandparent_title: "Eigene Serie", friendly_name: FREMD, user: FREMD }] };
      default:
        return null;
    }
  };

  beforeAll(async () => {
    tautulli = createServer(async (req, res) => {
      const body = await new Promise<string>((ok) => {
        let t = "";
        req.on("data", (c) => (t += c));
        req.on("end", () => ok(t));
      });
      const p = new URLSearchParams(body);
      const cmd = p.get("cmd") ?? "";
      anfragen.push({ cmd, user_id: p.get("user_id") });
      const data = antwort(cmd, p);
      res.setHeader("content-type", "application/json").end(JSON.stringify({ response: { result: data === null ? "error" : "success", message: null, data } }));
    });
    ({ basis: APP, prozess: app } = await starteApp({ PLEX_URL: sektionenUrl, TAUTULLI_URL: await lausche(tautulli) }));
  });
  afterAll(() => {
    app?.kill();
    tautulli?.close();
  });

  const cookie = `foyer_session=${erzeugeSession({ p: 4242, n: "Testperson", l: [1, 2] }, process.env.FOYER_SESSION_SECRET!)}`;
  /** Die fremde Zahl 9999 wird im Inhalt gesucht; ein Dateiname des Builds mit dieser Ziffernfolge ist kein Leck */
  const ohneBuildPfade = (html: string) => html.replace(/\/_next\/static\/[^"'\\\s]+/g, "");

  it("ausgeloggt: Weiterleitung zur Anmeldung, kein Inhalt und kein Abruf bei Tautulli", async () => {
    for (const pfad of ["/statistik", "/statistik?zeitraum=365", "/statistik?user_id=4242"]) {
      const res = await fetch(APP + pfad, { redirect: "manual" });
      const text = await res.text();
      expect(res.status, pfad).toBeGreaterThanOrEqual(300);
      expect(res.status, pfad).toBeLessThan(400);
      expect(res.headers.get("location"), pfad).toContain("/login?next=%2Fstatistik");
      expect(text).not.toMatch(/Wann du schaust|Meistgeschaute|Eigene Serie/);
    }
    expect(anfragen.filter((a) => a.cmd.startsWith("get_plays") || a.cmd === "get_home_stats" || a.cmd === "get_history")).toEqual([]);
  });

  it("angemeldet: ein user_id in der Adresse wird ignoriert, Abrufe laufen nur mit der eigenen ID, keine fremden Namen", async () => {
    for (const pfad of ["/statistik?user_id=4243", "/statistik?zeitraum=365&user_id=4243&user_id=1", "/statistik?zeitraum=30&user_id[]=4243"]) {
      const res = await fetch(APP + pfad, { headers: { cookie }, redirect: "manual" });
      const text = await res.text();
      expect(res.status, pfad).toBe(200);
      expect(text, pfad).toContain("Wann du schaust");
      expect(text, pfad).toContain("Eigene Serie");
      expect(text, pfad).not.toContain(FREMD);
      expect(ohneBuildPfade(text), pfad).not.toMatch(/top_users|9\.999|9999/);
    }
    // Jeder Abruf trägt die eigene ID; keiner fragt ohne Person (das wären Daten aller) oder mit der aus der Adresse
    expect(anfragen.length).toBeGreaterThan(0);
    expect(new Set(anfragen.map((a) => a.user_id))).toEqual(new Set(["4242"]));
  });

  it("Bereich Server: Zahlen aller ohne Namen und ohne Rangliste von Personen; ein user_id in der Adresse ändert nichts", async () => {
    const vorher = anfragen.length;
    for (const pfad of ["/statistik?bereich=server", "/statistik?bereich=server&zeitraum=365&user_id=4243"]) {
      const res = await fetch(APP + pfad, { headers: { cookie }, redirect: "manual" });
      const text = await res.text();
      expect(res.status, pfad).toBe(200);
      expect(text, pfad).toContain("Wann geschaut wird");
      expect(text, pfad).not.toContain(FREMD);
      expect(ohneBuildPfade(text), pfad).not.toMatch(/top_users|9\.999|9999|Meiste Folgen/);
    }
    // Der Server fragt ohne Person (alle), nie mit der ID aus der Adresse
    const neu = anfragen.slice(vorher);
    expect(neu.length).toBeGreaterThan(0);
    expect(neu.some((a) => a.user_id === "4243")).toBe(false);
  });
});

/**
 * Rollen (docs/security-design.md → Visibility per page): ausgeloggt, Plex-Konto ohne Freigabe, nur Bibliotheken 1 und 2, mehr Bibliotheken, Owner.
 * Jede Seite als HTML und als RSC-Strom (so lädt der Client beim Navigieren nach; dort steckt auch der Suchindex).
 */
describe("Rollen über alle Seiten, HTML und RSC", () => {
  const secret = () => process.env.FOYER_SESSION_SECRET!;
  const cookie = (p: number, l: number[]) => `foyer_session=${erzeugeSession({ p, n: "Test", l }, secret())}`;
  const ALLE = [...new Set([
    ...dateien("src/app").filter((f) => /(?:^|\/)page\.(tsx?|mdx?)$/.test(f) && !f.includes("["))
      .map((f) => "/" + relative("src/app", dirname(f))),
    ...GERAETE.map((g) => `/geraete/${g.slug}`),
    ...dateien("src/content/de/anleitungen").filter((f) => f.endsWith(".mdx")).map((f) => `/geraete/${relative("src/content/de/anleitungen", f).replace(/\.mdx$/, "")}`),
    ...dateien("src/content/de/hilfe").filter((f) => f.endsWith(".mdx")).map((f) => `/hilfe/${relative("src/content/de/hilfe", f).replace(/\.mdx$/, "")}`),
  ])];
  const GEHEIM = [/experimentell/, /erst beim Abspielen geladen/, /Der Server hat 4K-Bibliotheken/, /Filme - 4K/, /Anime/, /Heimvideos/, /Konzerte/, /Dokumentationen/, /Archiv/, /Remux/];
  const ROLLEN = [
    { name: "ausgeloggt", c: undefined, angemeldet: false },
    // Cookie mit allen Bibliotheken, aber ohne Freigabe in shared_servers: das Cookie allein zählt nie
    { name: "ohne Freigabe", c: () => cookie(4244, [1, 2, 5, 11, 16]), angemeldet: false },
    { name: "Bibliotheken 1+2", c: () => cookie(4242, [1, 2]), angemeldet: true },
    { name: "Owner", c: () => cookie(1, []), angemeldet: true },
  ];
  const holen = async (pfad: string, c?: string, rsc = false) => {
    // RSC wie der Client beim Navigieren: Kopf `rsc: 1` und der Cache-Busting-Parameter `_rsc` (ohne weitere Köpfe leer),
    // sonst antwortet Next 16 nur mit einer Umleitung und es gäbe nichts zu prüfen
    const url = BASIS + pfad + (rsc ? `${pfad.includes("?") ? "&" : "?"}_rsc` : "");
    const res = await fetch(url, { headers: { ...(c ? { cookie: c } : {}), ...(rsc ? { rsc: "1" } : {}) }, redirect: "manual" });
    if (rsc) expect(res.headers.get("location") ?? "", `RSC-Umleitung für ${pfad}`).not.toMatch(/_rsc/);
    if (rsc && res.status === 200) expect(res.headers.get("content-type"), `RSC für ${pfad}`).toContain("text/x-component");
    const t = await res.text();
    const nonce = /nonce="([^"]+)"/.exec(t)?.[1] ?? /"nonce":"([^"]+)"/.exec(t)?.[1];
    return { res, text: nonce ? t.replaceAll(nonce, "") : t };
  };

  for (const rolle of ROLLEN) {
    it(`${rolle.name}: keine Zugangsdaten, private Antworten, richtige Sicht`, async () => {
      const c = rolle.c?.();
      for (const pfad of ALLE) {
        for (const rsc of [false, true]) {
          const { res, text } = await holen(pfad, c, rsc);
          const wo = `${pfad}${rsc ? " (RSC)" : ""} als ${rolle.name}`;
          for (const [name, wert] of WERTE) expect(text.includes(wert!), `${name} in ${wo}`).toBe(false);
          expect(text, wo).not.toMatch(/X-Plex-Token|NUTZERTOKEN|127\.0\.0\.1:9\b|plex\.tv\/users/);
          // Die Kuma-Adresse (KUMA_URL, leak-env.sh) führt nur Angemeldete zur Statusseite, die Seerr-Adresse nur Angemeldete zu Seerr
          if (!rolle.angemeldet) expect(text, `Statuslink in ${wo}`).not.toMatch(/127\.0\.0\.1:8\b/);
          if (!rolle.angemeldet) expect(text, `Seerr-Link in ${wo}`).not.toMatch(/127\.0\.0\.1:7\b/);
          // Die eigenen Adressen aus foyer.yaml: Seerr und Status nur für Angemeldete, auf jeder Seite außer `/login` (dort Plex Web, siehe den wartenden Test unten)
          if (!rolle.angemeldet && !LOGIN_SEITEN.includes(pfad)) expect(text, `Adresse aus foyer.yaml in ${wo}`).not.toMatch(ADRESSEN_MUSTER);
          if (!rolle.angemeldet) expect(text, `Hinweis des Betreibers in ${wo}`).not.toMatch(HINWEIS_MUSTER);
          if (!rolle.angemeldet) expect(text, `Seerr- oder Statusadresse in ${wo}`).not.toMatch(new RegExp(`${ADRESSEN.seerr}|${ADRESSEN.status}`.replaceAll(".", "\\.")));
          if (res.status === 200) expect(res.headers.get("cache-control") ?? "", `Cache-Control ${wo}`).toMatch(/private|no-store/);
          if (!rolle.angemeldet && !LOGIN_SEITEN.includes(pfad)) {
            expect(res.status, wo).toBe(307);
            expect(res.headers.get("location"), wo).toContain("/login?next=");
            expect(text, wo).toBe(new URL(res.headers.get("location")!, BASIS).pathname + new URL(res.headers.get("location")!, BASIS).search);
          }
          if (rolle.angemeldet && ![...NUR_OWNER, "/login"].includes(pfad)) expect(res.status, wo).toBe(200);
          // Ausgeloggt und ohne Freigabe: kein Bibliotheksname, nirgends. Mit 1+2 nichts Fremdes, auch nicht auf /bibliothek
          if (!rolle.angemeldet || rolle.name === "Bibliotheken 1+2")
            for (const re of GEHEIM) expect(text, `${re} in ${wo}`).not.toMatch(re);
        }
        if (NUR_OWNER.includes(pfad)) expect((await holen(pfad, c)).res.status, `${pfad} als ${rolle.name}`).toBe(rolle.name === "Owner" ? 200 : rolle.angemeldet ? 404 : 307);
      }
      const start = (await holen("/", c)).text;
      expect(start.includes("Abmelden"), `Kontomenü als ${rolle.name}`).toBe(rolle.angemeldet);
    });
  }

  it("jede public/-Datei und jeder Route-Handler bleibt ohne Sitzung und ohne Freigabe geschlossen", async () => {
    const statisch = dateien("public").map((f) => "/" + relative("public", f)).filter((p) => !OEFFENTLICHE_DATEIEN.includes(p));
    const handler = dateien("src/app").filter((f) => f.endsWith("/route.ts"))
      .map((f) => "/" + relative("src/app", dirname(f)).replace("[ratingKey]", "1").replace("[art]", "poster").replace("[id]", "1").replace("[datei]", "poster.jpg"))
      .filter((p) => !OFFENE_HANDLER.includes(p));
    const pfade = [...statisch, ...handler, "/sitemap.xml", "/unbekannt.jpg", "/_next/image?url=%2Fanleitungen%2Flg%2F1.webp&w=640&q=75"];
    expect(statisch.length).toBeGreaterThan(100);
    for (const c of [undefined, cookie(4244, [1, 2])]) for (const pfad of pfade) {
      const { res, text } = await holen(pfad, c);
      expect([401, 404], pfad).toContain(res.status);
      expect(text, pfad).toBe("");
      expect(res.headers.get("cache-control"), pfad).toContain("no-store");
    }
    // Gleiche Dateien mit gültiger Sitzung erreichbar, mit erneuter Berechtigungsprüfung nach Abmelden.
    for (const pfad of [statisch.find((p) => p.startsWith("/anleitungen/"))!, statisch.find((p) => p.startsWith("/hilfe/"))!, statisch.find((p) => p.startsWith("/onboarding/"))!]) {
      const res = await fetch(BASIS + pfad, { headers: { cookie: cookie(4242, [1, 2]) } });
      expect(res.status, pfad).toBe(200);
      expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
      expect(res.headers.get("cache-control"), pfad).toMatch(/private.*no-cache/);
    }
  });

  it("ungültige Cookies, RSC-Prefetch und gefälschte interne Header geben keinerlei Inhalt zurück", async () => {
    const jetzt = Math.floor(Date.now() / 1000);
    const cookies = [undefined, "foyer_session=kaputt", `foyer_session=${erzeugeSession({ p: 4242, n: "Test", l: [1, 2] }, "fremd".repeat(9))}`,
      `foyer_session=${erzeugeSession({ p: 4242, n: "Test", l: [1, 2] }, secret(), jetzt - SESSION_TTL_S)}`, cookie(4244, [1, 2])];
    for (const c of cookies) for (const pfad of ALLE.filter((p) => !LOGIN_SEITEN.includes(p))) {
      const res = await fetch(BASIS + pfad + "?_rsc=intern", { redirect: "manual", headers: {
        ...(c ? { cookie: c } : {}), rsc: "1", "next-router-prefetch": "1", purpose: "prefetch", "x-foyer-pfad": "/login", "x-foyer-ziel": "/login", "x-middleware-subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy",
      } });
      expect(res.status, pfad).toBe(307);
      const ziel = new URL(res.headers.get("location")!, BASIS);
      expect(ziel.pathname).toBe("/login");
      expect(ziel.searchParams.get("next"), pfad).toBe(pfad);
      expect(await res.text(), pfad).toBe(ziel.pathname + ziel.search);
    }
  });

  it("Login und Rücksprung enthalten weder Seitenhülle noch Suchindex, nur die allgemeine Vorschau", async () => {
    for (const pfad of ["/login", "/login/fertig"]) for (const rsc of [false, true]) {
      const { res, text } = await holen(pfad, undefined, rsc);
      expect(res.status).toBe(200);
      expect(text).not.toMatch(/class="(?:top|tabbar|foot|search-dlg)"|data-search|"index":\[|\\"index\\":\[/);
      for (const h of hilfe("de")) expect(text, h.slug).not.toContain(h.kurz);
      expect(text).not.toContain("Film startet nicht");
      expect(text).not.toContain("fuss-dienste");
      if (!rsc) {
        expect(text).toContain("<title>Foyer</title>");
        expect(text).toContain('property="og:image"');
        expect(text).toContain('name="description" content="Plex für Foyer einrichten: Anleitungen für jedes Gerät, Bibliotheken und Hilfe."');
      }
    }
  });

  // ausgeloggt (und ohne Freigabe) bekommt `/login` keine Adressen der Instanz (plexWebUrl, seerr.url, kuma.statusseite)
  it("ausgeloggt und ohne Freigabe: /login und /login/fertig nennen keine Adresse aus foyer.yaml, HTML und RSC", async () => {
    for (const c of [undefined, cookie(4244, [1, 2])]) for (const pfad of LOGIN_SEITEN) for (const rsc of [false, true]) {
      const { text } = await holen(pfad, c, rsc);
      expect(text, `${pfad}${rsc ? " (RSC)" : ""}`).not.toMatch(ADRESSEN_MUSTER);
    }
  });

  it("Betreiber-Hinweise: nur angemeldet an ihren Orten, als Text; Akzent gesetzt", async () => {
    for (const c of [undefined, cookie(4244, [1, 2])]) for (const pfad of LOGIN_SEITEN) for (const rsc of [false, true]) {
      expect((await holen(pfad, c, rsc)).text, `${pfad}${rsc ? " (RSC)" : ""}`).not.toMatch(HINWEIS_MUSTER);
    }
    const c = cookie(4242, [1, 2]);
    const orte: [string, string][] = [["/", HINWEISE.start], ["/bibliothek", HINWEISE.bibliothek], ["/bibliothek", HINWEISE.wuensche], ["/hilfe", HINWEISE.hilfe]];
    for (const [pfad, hinweis] of orte) {
      const { text } = await holen(pfad, c);
      expect(text, pfad).toContain(hinweis.split(" <b>")[0].split("\n")[0]);
      expect(text, pfad).toContain("--accent:#3a86ff");
    }
    const hilfe = (await holen("/hilfe", c)).text;
    expect(hilfe).toContain("&lt;b&gt;nicht fett&lt;/b&gt;");
    expect(hilfe).not.toContain("<b>nicht fett</b>");
    // Der Hinweis zu Wünschen gehört nur dorthin, nicht auf die Hilfe
    expect(hilfe).not.toContain("HINWEIS-WUENSCHE");
    // Der Akzent ist öffentlich (nur eine Farbe), steht aber nur als geprüfter Wert im style-Attribut
    expect((await holen("/login")).text).toMatch(/style="--accent:#3a86ff;--on-accent:#111"/);
  });

  it("ohne Freigabe: /login sagt, dass das Konto keinen Zugang hat", async () => {
    const { text } = await holen("/login", cookie(4244, [1, 2]));
    expect(text).toContain("Dieses Plex-Konto hat keinen Zugang");
  });

  it("Bild-Proxy je Rolle: ausgeloggt und ohne Freigabe nichts, fremde Bibliothek und fremder Avatar nichts", async () => {
    const pruefe = async (pfad: string, c: string | undefined, erlaubt: number[]) => {
      const res = await fetch(BASIS + pfad, { headers: c ? { cookie: c } : {} });
      const body = await res.text();
      expect(erlaubt, `${pfad}: ${res.status}`).toContain(res.status);
      expect(res.headers.get("cache-control")).toContain("no-store");
      for (const [, wert] of WERTE) expect(body.includes(wert!)).toBe(false);
    };
    for (const c of [undefined, cookie(4244, [1, 2])]) {
      for (const pfad of ["/img/1/poster", "/img/1/art?w=1280", "/img/avatar/4244", "/img/avatar/1"]) await pruefe(pfad, c, [404]);
    }
    // 1+2: Plex ist hier nicht erreichbar, erlaubte Bilder enden deshalb in 502, verbotene in 404; ein fremder Avatar immer 404
    await pruefe("/img/avatar/4243", cookie(4242, [1, 2]), [404]);
    await pruefe("/img/1/poster?w=9", cookie(4242, [1, 2]), [404]);
    await pruefe("/img/abc/poster", cookie(4242, [1, 2]), [404]);
    // Wunschposter: nur Dateinamen aus „Zuletzt gewünscht“; ein fremder Name ist immer 404 (Seerr ist hier unerreichbar, die Liste leer)
    await pruefe("/wunschbild/kTOeFV92c3QHJ3bEkT660P7BcWN.jpg", cookie(4242, [1, 2]), [404]);
    await pruefe("/wunschbild/..%2Fapi%2Fv1%2Fsettings", cookie(4242, [1, 2]), [404]);
  });

  it("Testbilder aus public/fixtures gibt es in Produktion nicht", async () => {
    for (const pfad of ["/fixtures/avatar.webp", "/fixtures/p/sintel.webp"]) expect((await fetch(BASIS + pfad)).status, pfad).toBe(404);
  });

  it("robots.txt sperrt alles, die Sitemap ist geschützt und leer, jede Antwort trägt noindex", async () => {
    const robots = await fetch(`${BASIS}/robots.txt`);
    expect(await robots.text()).toMatch(/User-Agent: \*\s+Disallow: \//);
    expect(robots.headers.get("x-robots-tag")).toContain("noindex");
    const gesperrt = await fetch(`${BASIS}/sitemap.xml`, { redirect: "manual" });
    expect(gesperrt.status).toBe(404);
    expect(await gesperrt.text()).toBe("");
    const map = await (await fetch(`${BASIS}/sitemap.xml`, { headers: { cookie: cookie(4242, [1, 2]) } })).text();
    expect(map).not.toContain("<loc>");
    for (const re of [/login/, /willkommen/, /admin/, /\/img\//, /fixtures/, ...GEHEIM]) expect(map).not.toMatch(re);
  });
});

/**
 * Inhaltsfilter (docs/security-design.md → Content filter): Plex verbirgt Personen mit `label!=4K` Titel mit diesem Label; der Guide zeigt sie ihnen
 * nirgends (Start, Bibliothek, Statistik, Sammlungen, Bild-Proxy). Dafür läuft eine dritte Instanz gegen ein Schein-Plex und ein Schein-Tautulli.
 * Film 500 ist sichtbar, Film 501 trägt das Label 4K; Sammlung 700 enthält nur 501, Sammlung 701 enthält 501 und einen weiteren Film.
 */
describe("Inhaltsfilter der Freigabe", () => {
  let APP: string;
  const SICHTBAR = "Sichtbarer Film";
  const VERBORGEN = "Verborgener Film";
  let plex: Server;
  let tautulli: Server;
  let app: ChildProcess;

  const film = (rk: number, titel: string, extra: object = {}) => ({ ratingKey: String(rk), type: "movie", title: titel, year: 2026, duration: 6_000_000, addedAt: Math.floor(Date.now() / 1000) - 3600, thumb: `/library/metadata/${rk}/thumb/1`, art: `/library/metadata/${rk}/art/1`, librarySectionID: 1, ...extra });
  const FILME = [film(500, SICHTBAR), film(501, VERBORGEN, { Collection: [{ tag: "Nur 4K" }, { tag: "Gemischt" }] })];
  const SAMMLUNGEN = [
    { ratingKey: "700", type: "collection", title: "Nur 4K", titleSort: "!040_Nur 4K", subtype: "movie", childCount: 1, thumb: "/library/metadata/700/thumb/1", librarySectionID: 1 },
    { ratingKey: "701", type: "collection", title: "Gemischt", titleSort: "!040_Gemischt", subtype: "movie", childCount: 2, thumb: "/library/metadata/701/thumb/1", librarySectionID: 1 },
  ];

  const tage = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400_000).toISOString().slice(0, 10));
  const reihe = (n: number, namen: string[]) => ({ categories: tage(n), series: namen.map((name) => ({ name, data: tage(n).map(() => 1) })) });
  const zeile = (rk: number, titel: string) => ({ title: titel, rating_key: rk, section_id: 1, users_watched: 3, total_plays: 5, total_duration: 3600, media_type: "movie" });
  const tautulliAntwort = (cmd: string, p: URLSearchParams): unknown => {
    switch (cmd) {
      case "get_libraries":
        return [{ section_id: 1, count: 2, child_count: null }, { section_id: 2, count: 0, child_count: 0 }];
      case "get_home_stats": {
        const rows = [zeile(500, SICHTBAR), zeile(501, VERBORGEN)];
        return [{ stat_id: "popular_movies", rows }, { stat_id: "top_movies", rows }, { stat_id: "top_tv", rows: [] }, { stat_id: "top_libraries", rows: [{ section_id: 1, section_type: "movie", total_plays: 5 }] }, { stat_id: "top_platforms", rows: [] }];
      }
      case "get_plays_by_date":
        return reihe(Number(p.get("time_range")), ["TV", "Movies"]);
      case "get_plays_by_stream_type":
        return reihe(Number(p.get("time_range")), ["Direct Play", "Direct Stream", "Transcode"]);
      case "get_history":
        return { data: [] };
      default:
        return null;
    }
  };

  beforeAll(async () => {
    plex = createServer((req, res) => {
      const u = new URL(req.url!, "http://plex.test");
      const mc = (x: object) => res.setHeader("content-type", "application/json").end(JSON.stringify({ MediaContainer: x }));
      const p = u.pathname;
      if (p === "/library/sections") return mc({ Directory: [{ key: 1, title: "Filme", type: "movie" }, { key: 2, title: "Serien", type: "show" }] });
      if (p.endsWith("/label")) return mc({ Directory: p.includes("/sections/1/") ? [{ key: "900", title: "4K" }] : [] });
      if (p === "/library/sections/1/all") {
        const nur = u.searchParams.has("label") ? FILME.filter((f) => f.ratingKey === "501") : FILME;
        return mc({ size: nur.length, totalSize: nur.length, Metadata: nur });
      }
      if (p.startsWith("/library/sections/") && p.endsWith("/all")) return mc({ size: 0, totalSize: 0, Metadata: [] });
      if (p === "/library/sections/1/collections") return mc({ Metadata: SAMMLUNGEN });
      if (p.endsWith("/collections")) return mc({ Metadata: [] });
      const meta = /^\/library\/metadata\/(\d+)$/.exec(p);
      if (meta) {
        const x = [...FILME, ...SAMMLUNGEN].find((m) => m.ratingKey === meta[1]);
        return x ? mc({ librarySectionID: 1, Metadata: [x] }) : (res.writeHead(404), res.end());
      }
      if (p === "/photo/:/transcode") return res.setHeader("content-type", "image/png").end(png);
      res.statusCode = 404;
      res.end();
    });
    tautulli = createServer(async (req, res) => {
      const body = await new Promise<string>((ok) => {
        let t = "";
        req.on("data", (c) => (t += c));
        req.on("end", () => ok(t));
      });
      const p = new URLSearchParams(body);
      const data = tautulliAntwort(p.get("cmd") ?? "", p);
      res.setHeader("content-type", "application/json").end(JSON.stringify({ response: { result: data === null ? "error" : "success", message: null, data } }));
    });
    const [PLEX_URL, TAUTULLI_URL] = await Promise.all([lausche(plex), lausche(tautulli)]);
    ({ basis: APP, prozess: app } = await starteApp({ PLEX_URL, TAUTULLI_URL }));
  });
  afterAll(() => {
    app?.kill();
    plex?.close();
    tautulli?.close();
  });

  const cookie = (p: number) => `foyer_session=${erzeugeSession({ p, n: "Test", l: [1, 2] }, process.env.FOYER_SESSION_SECRET!)}`;
  const seite = async (pfad: string, p: number, rsc = false) => {
    const res = await fetch(APP + pfad + (rsc ? `${pfad.includes("?") ? "&" : "?"}_rsc` : ""), { headers: { cookie: cookie(p), ...(rsc ? { rsc: "1" } : {}) }, redirect: "manual" });
    expect(res.status, `${pfad} für ${p}`).toBe(200);
    const t = await res.text();
    const nonce = /nonce="([^"]+)"/.exec(t)?.[1] ?? /"nonce":"([^"]+)"/.exec(t)?.[1];
    return nonce ? t.replaceAll(nonce, "") : t;
  };
  const bild = async (pfad: string, p: number) => (await fetch(APP + pfad, { headers: { cookie: cookie(p) } })).status;

  it("ohne Filter (4242) sieht alles; die Titel sind also da und werden nur wegen des Filters verborgen", async () => {
    for (const pfad of ["/", "/bibliothek", "/statistik"]) {
      const t = await seite(pfad, 4242);
      expect(t, pfad).toContain(SICHTBAR);
      expect(t, pfad).toContain(VERBORGEN);
    }
    expect(await seite("/sammlungen", 4242)).toContain("Nur 4K");
    for (const rk of [500, 501, 700, 701]) expect(await bild(`/img/${rk}/poster`, 4242), `Bild ${rk}`).toBe(200);
  });

  it("label!=4K (4245): Titel mit Label fehlt auf Start, Bibliothek, Statistik und in den Sammlungen, als HTML und als RSC", async () => {
    for (const rsc of [false, true]) {
      for (const pfad of ["/", "/bibliothek", "/statistik"]) {
        const t = await seite(pfad, 4245, rsc);
        const wo = `${pfad}${rsc ? " (RSC)" : ""}`;
        expect(t, wo).toContain(SICHTBAR);
        expect(t, wo).not.toContain(VERBORGEN);
        expect(t, wo).not.toMatch(/\/img\/501\//);
      }
      const sammlungen = await seite("/sammlungen", 4245, rsc);
      expect(sammlungen, "Sammlungen").toContain("Gemischt");
      expect(sammlungen, "Sammlungen").not.toContain("Nur 4K");
      expect(sammlungen, "Sammlungen").not.toMatch(/\/img\/(501|700)\//);
    }
  });

  it("Bild-Proxy (4245): 404 für den Titel mit Label und die Sammlung, die nur daraus besteht; andere Bilder 200", async () => {
    expect(await bild("/img/501/poster", 4245)).toBe(404);
    expect(await bild("/img/501/art?w=1280", 4245)).toBe(404);
    expect(await bild("/img/700/poster", 4245)).toBe(404);
    expect(await bild("/img/500/poster", 4245)).toBe(200);
    expect(await bild("/img/701/poster", 4245)).toBe(200);
    // Ein ETag aus einer Sitzung ohne Filter bestätigt dem Gefilterten nichts (die Prüfung kommt vor dem 304)
    const etag = (await fetch(`${APP}/img/501/poster`, { headers: { cookie: cookie(4242) } })).headers.get("etag")!;
    expect((await fetch(`${APP}/img/501/poster`, { headers: { cookie: cookie(4245), "if-none-match": etag } })).status).toBe(404);
  });

  it("nicht auswertbarer Filter (4246): alle Filme verborgen, Bilder 404", async () => {
    for (const pfad of ["/", "/bibliothek", "/statistik"]) {
      const t = await seite(pfad, 4246);
      expect(t, pfad).not.toContain(SICHTBAR);
      expect(t, pfad).not.toContain(VERBORGEN);
    }
    for (const rk of [500, 501, 700, 701]) expect(await bild(`/img/${rk}/poster`, 4246), `Bild ${rk}`).toBe(404);
  });

  // Seerr ist hier über die Umgebung eingerichtet (SEERR_URL aus leak-env.sh), aber ohne seerr.url in foyer.yaml; dann gibt es keinen Link, nie die interne Adresse
  it("ohne seerr.url kein Seerr-Link, auch nicht auf SEERR_URL", async () => {
    for (const pfad of ["/", "/bibliothek", "/hilfe"]) for (const rsc of [false, true]) expect(await seite(pfad, 4242, rsc), pfad).not.toMatch(/127\.0\.0\.1:7\b/);
  });

  it("Zwischenspeicher getrennt: nach den gefilterten Personen sieht 4242 wieder alles", async () => {
    expect(await seite("/", 4242)).toContain(VERBORGEN);
  });

  it("Admin (Owner) bleibt ungefiltert", async () => {
    expect(await bild("/img/501/poster", 1)).toBe(200);
  });
});

/**
 * Seerr, Uptime Kuma und laufende Streams mit ERFOLGREICHEN Antworten (die anderen Instanzen oben treffen auf unerreichbare Dienste).
 * Eine vierte Instanz gegen Schein-Plex, Schein-Tautulli, Schein-Seerr und Schein-Kuma. Geprüft wird für Ausgeloggt, die eingeschränkte
 * Person (4242: Bibliotheken 1 und 2), eine Person mit mehr Freigaben (4243: dazu 5 und die ausgeblendete 11) und den Owner (1):
 * - Wünsche: einer sichtbar, einer aus einer nicht freigegebenen Bibliothek, einer aus einer ausgeblendeten, einer ohne Ordnerzuordnung
 *   (und einer ohne Ordner ohne Standard, einer in 4K); Titel, Poster (`/wunschbild`) und der Name hinter der Anfrage.
 * - Laufende Streams (`get_activity`): ein fremder Stream eines Titels, den 4242 nicht sehen darf (Bibliothek 5), und einer aus der
 *   ausgeblendeten Bibliothek; Titel, Poster, Person, Gerät, IP und App-Version dürfen nirgends stehen, auch nicht in `/api/live` und `/img`.
 * - Admin-Daten (IP des Players, App-Version) nur für den Owner und nur auf `/admin`.
 */
describe("Schein-Seerr, Schein-Kuma und laufende Streams", () => {
  let APP: string;
  let seerrHost: string;
  let kumaHost: string;
  const OWNER = 1;
  const SEITEN_NUTZER = ["/", "/bibliothek", "/statistik", "/sammlungen", "/hilfe", "/geraete", "/willkommen"];

  // --- Schein-Plex: Bibliotheken 1, 2, 5 (4K, nicht für 4242) und 11 (in foyer.yaml ausgeblendet); Titel 610 in 5, 611 in 1, 612 in 11 ---
  const SEKT = [{ key: 1, title: "Filme", type: "movie" }, { key: 2, title: "Serien", type: "show" }, { key: 5, title: "Filme - 4K", type: "movie" }, { key: 11, title: "Filme - Archiv", type: "movie" }];
  const TITEL_BIB: Record<string, number> = { 610: 5, 611: 1, 612: 11 };
  const meta = (rk: string) => ({ ratingKey: rk, type: "movie", title: `Titel ${rk}`, year: 2026, thumb: `/library/metadata/${rk}/thumb/1`, art: `/library/metadata/${rk}/art/1`, librarySectionID: TITEL_BIB[rk] });
  // „Zuletzt hinzugefügt“: je Bibliothek ein neuer Film (Filme sichtbar für alle, 4K nur mit Freigabe, Archiv ausgeblendet)
  const NEU: Record<number, { ratingKey: string; title: string }> = { 1: { ratingKey: "711", title: "Neu Sichtbar Alpha" }, 5: { ratingKey: "712", title: "Neu Vier K Beta" }, 11: { ratingKey: "713", title: "Neu Archiv Gamma" } };
  const neuItems = (sektion: number) => (NEU[sektion] ? [{ ...NEU[sektion], type: "movie", year: 2026, addedAt: Math.floor(Date.now() / 1000) - 3600, thumb: `/library/metadata/${NEU[sektion].ratingKey}/thumb/1`, guid: `plex://movie/${NEU[sektion].ratingKey}` }] : []);
  const transcode: string[] = [];

  // --- Schein-Tautulli: drei laufende Streams fremder Personen ---
  const STREAM_GEHEIM = ["Heimlicher Film", "Archivierter Stream", "Fremde Person Zett", "Gerät Zett Wohnzimmer", "Andere Person Yps", "Gerät Yps Küche", "Gerät Archiv Keller", "203.0.113.55", "203.0.113.77", "203.0.113.88", "4711.0815.1", "4711.0815.2", "4711.0815.3"];
  const strom = (o: object) => ({ media_type: "movie", year: 2026, state: "playing", view_offset: 60_000, duration: 6_000_000, progress_percent: 1, location: "lan", container: "mkv", stream_container: "mkv", transcode_decision: "direct play", video_decision: "direct play", audio_decision: "direct play", video_full_resolution: "1080p", stream_video_full_resolution: "1080p", product: "Plex for Roku", platform: "Roku", ...o });
  const SESSIONS = [
    strom({ user_id: 4243, friendly_name: "Fremde Person Zett", title: "Heimlicher Film", full_title: "Heimlicher Film", rating_key: 610, section_id: 5, library_name: "Filme - 4K", player: "Gerät Zett Wohnzimmer", ip_address: "203.0.113.55", product_version: "4711.0815.1" }),
    strom({ user_id: 4244, friendly_name: "Andere Person Yps", title: "Sichtbarer Stream", full_title: "Sichtbarer Stream", rating_key: 611, section_id: 1, library_name: "Filme", player: "Gerät Yps Küche", ip_address: "203.0.113.77", product_version: "4711.0815.2" }),
    strom({ user_id: 4243, friendly_name: "Fremde Person Zett", title: "Archivierter Stream", full_title: "Archivierter Stream", rating_key: 612, section_id: 11, library_name: "Filme - Archiv", player: "Gerät Archiv Keller", ip_address: "203.0.113.88", product_version: "4711.0815.3" }),
  ];
  const tage = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400_000).toISOString().slice(0, 10));
  const reihe = (n: number, namen: string[]) => ({ categories: tage(n), series: namen.map((name) => ({ name, data: tage(n).map(() => 1) })) });
  const tautulliAntwort = (cmd: string, p: URLSearchParams): unknown => {
    switch (cmd) {
      case "get_activity":
        return { stream_count: SESSIONS.length, total_bandwidth: 3000, sessions: SESSIONS };
      case "get_libraries":
        return SEKT.map((s) => ({ section_id: s.key, count: 1, child_count: null }));
      case "get_libraries_table":
        return { data: [] };
      case "get_library_media_info":
        return { total_file_size: 0 };
      case "get_home_stats":
        return ["popular_movies", "popular_tv", "top_movies", "top_tv", "top_libraries", "top_platforms"].map((stat_id) => ({ stat_id, rows: [] }));
      case "get_plays_by_date":
        return reihe(Number(p.get("time_range")), ["TV", "Movies"]);
      case "get_plays_by_stream_type":
        return reihe(Number(p.get("time_range")), ["Direct Play", "Direct Stream", "Transcode"]);
      case "get_history":
        return { data: [] };
      default:
        return null;
    }
  };

  // --- Schein-Seerr: Wünsche mit der Person dahinter; Titel und Poster je TMDB-ID; mitgeschrieben wird, welche Poster geholt wurden ---
  const wunsch = (id: number, art: "movie" | "tv", rootFolder: string | null, extra: object = {}) => ({ id, type: art, status: 2, is4k: false, rootFolder, createdAt: new Date(Date.now() - id * 3600_000).toISOString(), media: { tmdbId: 1000 + id, status: 3, ratingKey: null }, requestedBy: { displayName: "Fremde Person Zett", email: "zett@example.com" }, ...extra });
  const WUENSCHE = [
    wunsch(1, "movie", "/data/Filme"),
    wunsch(2, "tv", "/data/Serien"),
    wunsch(3, "movie", "/data/Filme-4K"),
    wunsch(4, "movie", "/data/Archiv"),
    wunsch(5, "movie", "/data/Unbekannt"),
    wunsch(6, "tv", null),
    wunsch(7, "movie", "/data/Filme", { is4k: true }),
  ];
  const TITEL_WUNSCH: Record<number, { titel: string; datei: string }> = {
    1001: { titel: "Wunsch Sichtbar Alpha", datei: "AlphaPoster0001.jpg" },
    1002: { titel: "Wunsch Serie Beta", datei: "BetaPoster00002.jpg" },
    1003: { titel: "Wunsch Fremde Bibliothek Gamma", datei: "GammaPoster0003.jpg" },
    1004: { titel: "Wunsch Ausgeblendet Delta", datei: "DeltaPoster0004.jpg" },
    1005: { titel: "Wunsch Ohne Ordner Epsilon", datei: "EpsilonPoster005.jpg" },
    1006: { titel: "Wunsch Serie Ohne Standard Zeta", datei: "ZetaPoster00006.jpg" },
    1007: { titel: "Wunsch Vier K Eta", datei: "EtaPoster000007.jpg" },
  };
  const wunschTitel = (tmdb: number) => TITEL_WUNSCH[tmdb].titel;
  const wunschDatei = (tmdb: number) => TITEL_WUNSCH[tmdb].datei;
  const [ALPHA, BETA, GAMMA, DELTA, EPSILON, ZETA, ETA] = [1001, 1002, 1003, 1004, 1005, 1006, 1007];
  const posterAbrufe: string[] = [];
  const seerrKeys: (string | string[] | undefined)[] = [];

  // --- Schein-Kuma: Monitor 1 läuft, Monitor 2 nicht ---
  const KUMA_DIENSTE = ["Dienst Alpha Schein", "Dienst Beta Schein"];

  let plex: Server, tautulli: Server, seerr: Server, kuma: Server;
  let app: ChildProcess;

  beforeAll(async () => {
    plex = createServer((req, res) => {
      const u = new URL(req.url!, "http://plex.test");
      const mc = (x: object) => jsonAntwort(res, { MediaContainer: x });
      const p = u.pathname;
      if (p === "/library/sections") return mc({ Directory: SEKT });
      if (p.endsWith("/label")) return mc({ Directory: [] });
      const alle = /^\/library\/sections\/(\d+)\/all$/.exec(p);
      if (alle) return mc({ size: neuItems(Number(alle[1])).length, totalSize: neuItems(Number(alle[1])).length, Metadata: neuItems(Number(alle[1])) });
      if (p.endsWith("/collections")) return mc({ Metadata: [] });
      const m = /^\/library\/metadata\/(\d+)$/.exec(p);
      if (m) return TITEL_BIB[m[1]] ? mc({ librarySectionID: TITEL_BIB[m[1]], Metadata: [meta(m[1])] }) : (res.writeHead(404), res.end());
      if (p === "/photo/:/transcode") {
        transcode.push(u.searchParams.get("url") ?? "");
        return res.setHeader("content-type", "image/png").end(png);
      }
      res.statusCode = 404;
      res.end();
    });
    tautulli = createServer(async (req, res) => {
      const p = new URLSearchParams(await koerper(req));
      const data = tautulliAntwort(p.get("cmd") ?? "", p);
      jsonAntwort(res, { response: { result: data === null ? "error" : "success", message: null, data } });
    });
    seerr = createServer((req, res) => {
      const u = new URL(req.url!, "http://seerr.test");
      const bild = /^\/imageproxy\/tmdb\/t\/p\/w300_and_h450_face\/([^/]+)$/.exec(u.pathname);
      if (bild) {
        posterAbrufe.push(bild[1]);
        return res.setHeader("content-type", "image/png").end(png);
      }
      seerrKeys.push(req.headers["x-api-key"]);
      if (req.headers["x-api-key"] !== process.env.SEERR_KEY) return (res.statusCode = 401), res.end();
      if (u.pathname === "/api/v1/request") return jsonAntwort(res, { pageInfo: { results: WUENSCHE.length }, results: WUENSCHE });
      const t = /^\/api\/v1\/(?:movie|tv)\/(\d+)$/.exec(u.pathname);
      if (t && TITEL_WUNSCH[Number(t[1])]) return jsonAntwort(res, { title: TITEL_WUNSCH[Number(t[1])].titel, name: TITEL_WUNSCH[Number(t[1])].titel, releaseDate: "2025-05-01", posterPath: `/${TITEL_WUNSCH[Number(t[1])].datei}` });
      res.statusCode = 404;
      res.end();
    });
    kuma = createServer((req, res) => {
      const pfad = new URL(req.url!, "http://kuma.test").pathname;
      if (pfad === `/api/status-page/heartbeat/${process.env.KUMA_SLUG}`) return jsonAntwort(res, { heartbeatList: { 1: [{ status: 1 }], 2: [{ status: 0 }] } });
      const badge = /^\/api\/badge\/\d+\/uptime\/(\d+)$/.exec(pfad);
      if (badge) return res.setHeader("content-type", "image/svg+xml").end(`<svg xmlns="http://www.w3.org/2000/svg"><title>Uptime (${badge[1]}h): 99.50%</title></svg>`);
      res.statusCode = 404;
      res.end();
    });
    const [PLEX_URL, TAUTULLI_URL, SEERR_URL, KUMA_URL] = await Promise.all([lausche(plex), lausche(tautulli), lausche(seerr), lausche(kuma)]);
    seerrHost = new URL(SEERR_URL).host;
    kumaHost = new URL(KUMA_URL).host;
    const konfig = join(TESTORDNER, "mit-diensten.yaml");
    // Eigene Adressen für Plex Web und Seerr, aber KEINE `kuma.statusseite`: der wartende Test unten prüft, dass es dann keinen Link auf KUMA_URL gibt
    writeFileSync(konfig, `plexWebUrl: https://${ADRESSEN.plex}/web/index.html
seerr:
  url: https://${ADRESSEN.seerr}
  ordner: { /data/Filme: Filme, /data/Serien: Serien, /data/Filme-4K: Filme - 4K, /data/Archiv: Filme - Archiv }
  standard: { filme: Filme }
kuma:
  dienste:
    - { id: 1, name: ${KUMA_DIENSTE[0]} }
    - { id: 2, name: ${KUMA_DIENSTE[1]} }
bibliotheken:
  - { name: Filme, standard: true }
  - { name: Filme - 4K, merkmale: [4k] }
  - { name: Filme - Archiv, ausblenden: true }
`);
    ({ basis: APP, prozess: app } = await starteApp({ FOYER_CONFIG: konfig, PLEX_URL, TAUTULLI_URL, SEERR_URL, KUMA_URL }));
  });
  afterAll(() => {
    app?.kill();
    for (const s of [plex, tautulli, seerr, kuma]) s?.close();
  });

  const cookie = (p: number) => `foyer_session=${erzeugeSession({ p, n: "Test", l: [1, 2] }, process.env.FOYER_SESSION_SECRET!)}`;
  /** HTML oder RSC; die Nonce (zufällig, steht auch im RSC-Strom) wird entfernt */
  const hole = async (pfad: string, p?: number, rsc = false) => {
    const res = await fetch(APP + pfad + (rsc ? `${pfad.includes("?") ? "&" : "?"}_rsc` : ""), { headers: { ...(p ? { cookie: cookie(p) } : {}), ...(rsc ? { rsc: "1" } : {}) }, redirect: "manual" });
    const t = await res.text();
    const nonce = /nonce="([^"]+)"/.exec(t)?.[1] ?? /"nonce":"([^"]+)"/.exec(t)?.[1];
    return { status: res.status, text: nonce ? t.replaceAll(nonce, "") : t };
  };
  const status = async (pfad: string, p?: number) => (await fetch(APP + pfad, { headers: p ? { cookie: cookie(p) } : {} })).status;
  const live = async (p: number) => {
    const res = await fetch(`${APP}/api/live`, { headers: { cookie: cookie(p) } });
    expect(res.status, `/api/live für ${p}`).toBe(200);
    const text = await res.text();
    return { text, titel: ((JSON.parse(text) as { streams: { titel: string }[] } | null)?.streams ?? []).map((s) => s.titel).sort() };
  };
  /** Alle Seiten der Person, HTML und RSC, in einem Text */
  const alleSeiten = async (p: number) => {
    const teile: string[] = [];
    for (const pfad of SEITEN_NUTZER) for (const rsc of [false, true]) {
      const { status: st, text } = await hole(pfad, p, rsc);
      expect(st, `${pfad}${rsc ? " (RSC)" : ""} für ${p}`).toBe(200);
      teile.push(text);
    }
    return teile.join("\n");
  };
  const nichtDrin = (text: string, begriffe: string[], wo: string) => { for (const b of begriffe) expect(text.includes(b), `„${b}“ in ${wo}`).toBe(false); };

  it("Schein-Dienste antworten wirklich (sonst prüften die Tests unten nichts)", async () => {
    const start = (await hole("/", 4242)).text;
    for (const t of [wunschTitel(ALPHA), wunschTitel(BETA), ...KUMA_DIENSTE]) expect(start, t).toContain(t);
    expect(seerrKeys.length).toBeGreaterThan(0);
    // Der Schlüssel geht nur an Seerr und stimmt (sonst antwortet der Schein-Server mit 401)
    expect(seerrKeys.every((k) => k === process.env.SEERR_KEY)).toBe(true);
  });

  it("Wünsche, eingeschränkte Person (4242): nur Wünsche aus Filme und Serien, sonst nichts; Link nur auf seerr.url, keine Person dahinter", async () => {
    for (const rsc of [false, true]) {
      const { text } = await hole("/", 4242, rsc);
      for (const t of [ALPHA, BETA]) {
        expect(text, wunschTitel(t)).toContain(wunschTitel(t));
        expect(text, `Poster ${t}`).toContain(`/wunschbild/${wunschDatei(t)}`);
        expect(text, `Link ${t}`).toContain(`https://${ADRESSEN.seerr}/${t === BETA ? "tv" : "movie"}/${t}`);
      }
      for (const t of [GAMMA, DELTA, EPSILON, ZETA, ETA]) nichtDrin(text, [wunschTitel(t), wunschDatei(t), `/${t}`], `Start von 4242 (Wunsch ${t})`);
    }
    nichtDrin(await alleSeiten(4242), ["Fremde Person Zett", "zett@example.com", seerrHost, ...[GAMMA, DELTA, EPSILON, ZETA, ETA].flatMap((t) => [wunschTitel(t), wunschDatei(t)])], "den Seiten von 4242");
  });

  it("Wunschposter (/wunschbild) je Rolle: ausgeloggt nie, 4242 nur die eigenen, ausgeblendet und ohne Ordner nie, nicht einmal bei Seerr geholt", async () => {
    for (const t of [ALPHA, BETA, GAMMA, DELTA, EPSILON, ZETA, ETA]) expect(await status(`/wunschbild/${wunschDatei(t)}`), `ausgeloggt ${t}`).toBe(404);
    expect(posterAbrufe).toEqual([]);
    const res = await fetch(`${APP}/wunschbild/${wunschDatei(ALPHA)}`, { headers: { cookie: cookie(4242) } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toMatch(/private/);
    expect(await status(`/wunschbild/${wunschDatei(BETA)}`, 4242)).toBe(200);
    for (const t of [GAMMA, DELTA, EPSILON, ZETA, ETA]) expect(await status(`/wunschbild/${wunschDatei(t)}`, 4242), `4242 ${t}`).toBe(404);
    // Eine Datei, die in keiner Liste steht, ist nie ein Weg zu TMDB
    expect(await status("/wunschbild/UnbekanntesPoster99.jpg", 4242)).toBe(404);
    expect(new Set(posterAbrufe)).toEqual(new Set([wunschDatei(ALPHA), wunschDatei(BETA)]));
  });

  it("Wünsche, 4243 (mit 4K-Bibliothek) und Owner: dazu die Wünsche aus Filme - 4K; ausgeblendet, ohne Ordner und 4K-Anfrage nie", async () => {
    for (const p of [4243, OWNER]) {
      const text = await alleSeiten(p);
      for (const t of [ALPHA, BETA, GAMMA]) expect(text, `${wunschTitel(t)} für ${p}`).toContain(wunschTitel(t));
      nichtDrin(text, ["Fremde Person Zett", "zett@example.com", seerrHost, ...[DELTA, EPSILON, ZETA, ETA].flatMap((t) => [wunschTitel(t), wunschDatei(t)])], `den Seiten von ${p}`);
      expect(await status(`/wunschbild/${wunschDatei(GAMMA)}`, p), `Gamma für ${p}`).toBe(200);
      for (const t of [DELTA, EPSILON, ZETA, ETA]) expect(await status(`/wunschbild/${wunschDatei(t)}`, p), `${t} für ${p}`).toBe(404);
    }
    for (const t of [DELTA, EPSILON, ZETA, ETA]) expect(posterAbrufe, `Poster ${t} bei Seerr geholt`).not.toContain(wunschDatei(t));
  });

  it("Kuma: Dienste und Zustand nur für Angemeldete; die interne Kuma- und Seerr-Adresse und die Schlüssel stehen nirgends", async () => {
    for (const rsc of [false, true]) {
      const aus = await hole("/", undefined, rsc);
      expect(aus.status).toBe(307);
      nichtDrin(aus.text, KUMA_DIENSTE, "der Antwort ohne Sitzung");
    }
    for (const p of [4242, OWNER]) {
      const text = await alleSeiten(p);
      for (const d of KUMA_DIENSTE) expect(text, `${d} für ${p}`).toContain(d);
      // Monitor 2 meldet „down“: die Oberfläche zeigt das, nicht „alles läuft“
      expect(text, `Ausfall für ${p}`).not.toContain("Alle Dienste laufen");
      nichtDrin(text, [seerrHost, process.env.SEERR_KEY!, process.env.TAUTULLI_KEY!, process.env.PLEX_TOKEN!], `den Seiten von ${p}`);
    }
  });

  // ohne `kuma.statusseite` in foyer.yaml gibt es keinen Link zur Statusseite, auch nicht aus KUMA_URL
  it("ohne kuma.statusseite kein Link auf die interne Kuma-Adresse", async () => {
    for (const p of [4242, OWNER]) expect(await alleSeiten(p), `Seiten von ${p}`).not.toContain(kumaHost);
  });

  it("laufende Streams, eingeschränkte Person (4242): nur der sichtbare Stream; fremder Titel, Poster, Person, Gerät, IP und Version nirgends", async () => {
    transcode.length = 0;
    const l = await live(4242);
    expect(l.titel).toEqual(["Sichtbarer Stream"]);
    expect(l.text).toContain("/img/611/poster");
    nichtDrin(l.text, [...STREAM_GEHEIM, "/img/610/", "/img/612/"], "/api/live für 4242");
    nichtDrin(await alleSeiten(4242), [...STREAM_GEHEIM, "/img/610/", "/img/612/"], "den Seiten von 4242");
    // Bild-Proxy: der Titel aus der nicht freigegebenen Bibliothek und der aus der ausgeblendeten sind 404, auch Hintergrund und andere Breite
    for (const pfad of ["/img/610/poster", "/img/610/art?w=1280", "/img/610/poster?w=600", "/img/612/poster", "/img/612/art?w=1280"]) expect(await status(pfad, 4242), pfad).toBe(404);
    expect(await status("/img/611/poster", 4242)).toBe(200);
    expect(transcode.filter((u) => /\/(610|612)\//.test(u)), "Plex nach den Bildern gefragt, die 4242 nie sehen darf").toEqual([]);
  });

  it("laufende Streams, ausgeloggt: kein Inhalt, keine Bilder", async () => {
    const res = await fetch(`${APP}/api/live`);
    expect(res.status).toBe(401);
    expect(await res.text()).not.toMatch(/Stream|Film|Zett|Yps/);
    for (const pfad of ["/img/610/poster", "/img/611/poster", "/img/612/art"]) expect(await status(pfad), pfad).toBe(404);
    for (const rsc of [false, true]) {
      const { text } = await hole("/", undefined, rsc);
      nichtDrin(text, [...STREAM_GEHEIM, "Sichtbarer Stream", "/img/"], "der Antwort ohne Sitzung");
    }
  });

  it("laufende Streams, 4243 und Owner: ihre Titel mit Poster, nie die ausgeblendete Bibliothek, nie Person, Gerät, IP oder Version in /api/live und auf den Seiten", async () => {
    const personen = ["Fremde Person Zett", "Gerät Zett Wohnzimmer", "Andere Person Yps", "Gerät Yps Küche", "Gerät Archiv Keller", "203.0.113.", "4711.0815."];
    for (const p of [4243, OWNER]) {
      const l = await live(p);
      expect(l.titel, `/api/live für ${p}`).toEqual(["Heimlicher Film", "Sichtbarer Stream"]);
      nichtDrin(l.text, [...personen, "Archivierter Stream", "/img/612/"], `/api/live für ${p}`);
      expect(await status("/img/610/poster", p), `610 für ${p}`).toBe(200);
      expect(await status("/img/612/poster", p), `612 (ausgeblendet) für ${p}`).toBe(404);
      nichtDrin(await alleSeiten(p), [...personen, "Archivierter Stream", "/img/612/"], `den Seiten von ${p}`);
    }
  });

  it("Zuletzt hinzugefügt: je freigegebener Bibliothek eine Reihe mit Namen; nicht freigegebene oder ausgeblendete nie als Reihe, Name, Titel oder Poster", async () => {
    const reihe = (name: string) => `Zuletzt hinzugefügt: ${name}`;
    const GEHEIM_ARCHIV = [reihe("Filme - Archiv"), "Filme - Archiv", NEU[11].title, "/img/713/"];
    const GEHEIM_4K = [reihe("Filme - 4K"), NEU[5].title, "/img/712/"];
    for (const rsc of [false, true]) {
      const eingeschraenkt = (await hole("/", 4242, rsc)).text;
      expect(eingeschraenkt, "Titel in Filme für 4242").toContain(NEU[1].title);
      nichtDrin(eingeschraenkt, [...GEHEIM_4K, ...GEHEIM_ARCHIV], `der Startseite von 4242${rsc ? " (RSC)" : ""}`);
      for (const p of [4243, OWNER]) {
        const text = (await hole("/", p, rsc)).text;
        for (const t of [NEU[1].title, NEU[5].title]) expect(text, `${t} für ${p}`).toContain(t);
        expect(text, `Reihe 4K für ${p}`).toContain(reihe("Filme - 4K"));
        nichtDrin(text, GEHEIM_ARCHIV, `der Startseite von ${p}${rsc ? " (RSC)" : ""}`);
      }
    }
    // alle Seiten, nicht nur die Startseite: die ausgeblendete Bibliothek und ihr Titel tauchen nirgends auf
    for (const p of [4242, 4243, OWNER]) nichtDrin(await alleSeiten(p), [NEU[11].title, "/img/713/"], `den Seiten von ${p}`);
    expect(await status("/img/713/poster", 4243)).toBe(404);
  });

  it("Admin-Daten nur für den Owner: IP und App-Version stehen auf /admin, für alle anderen nirgends", async () => {
    expect((await hole("/admin")).status).toBe(307);
    for (const p of [4242, 4243]) expect((await hole("/admin", p)).status, `/admin für ${p}`).toBe(404);
    const admin = await hole("/admin", OWNER);
    expect(admin.status).toBe(200);
    for (const wert of ["203.0.113.55", "4711.0815.1"]) expect(admin.text, wert).toContain(wert);
    nichtDrin(admin.text, [process.env.PLEX_TOKEN!, process.env.TAUTULLI_KEY!, process.env.SEERR_KEY!, process.env.FOYER_SESSION_SECRET!, "zett@example.com"], "/admin");
    // ... und auch für den Owner nie auf der Startseite oder in /api/live
    nichtDrin((await hole("/", OWNER)).text, ["203.0.113.", "4711.0815."], "der Startseite des Owners");
    nichtDrin((await live(OWNER)).text, ["203.0.113.", "4711.0815."], "/api/live des Owners");
  });
});

/** Anmeldung von Anfang bis Ende gegen das Schein-plex.tv, mit den echten Routen und Cookies */
describe("Anmeldung über plex.tv (gemockt)", () => {
  const setCookies = (res: Response) => res.headers.getSetCookie();
  const post = (pfad: string, init: RequestInit = {}) => fetch(BASIS + pfad, { method: "POST", redirect: "manual", ...init, headers: { origin: BASIS, ...(init.headers as Record<string, string>) } });
  const wert = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
  /** Der Browser hat die PIN bei plex.tv angelegt und meldet sie dem Guide */
  const melden = (id: number, query = "", code = "pincode") =>
    post(`/api/auth/pin${query}`, { headers: { "content-type": "application/json" }, body: JSON.stringify({ id, code }) });

  it("Die PIN legt der Browser an: CSP erlaubt plex.tv, die Seite kennt nur die Client-ID", async () => {
    const res = await fetch(`${BASIS}/login`);
    expect(res.headers.get("content-security-policy")).toMatch(/connect-src 'self' https:\/\/plex\.tv;/);
    expect(await res.text()).toMatch(/foyer-[0-9a-f]{24}/);
  });

  it("gemeldete PIN wird geprüft: fehlend, kaputt oder unbekannt gibt 400 und kein Cookie", async () => {
    for (const body of [undefined, "kein json", JSON.stringify({ id: 77 }), JSON.stringify({ id: -1, code: "pincode" }), JSON.stringify({ id: 77, code: "a b" })]) {
      const res = await post("/api/auth/pin", { headers: { "content-type": "application/json" }, body });
      expect(res.status, String(body)).toBe(400);
      expect(setCookies(res).join(), String(body)).not.toContain("foyer_pin=");
    }
    const unbekannt = await melden(99);
    expect(unbekannt.status).toBe(400);
    expect(setCookies(unbekannt).join()).not.toContain("foyer_pin=");
  });

  it("fremde Herkunft darf nichts auslösen (CSRF)", async () => {
    for (const pfad of ["/api/auth/pin", "/api/auth/pruefen", "/api/auth/logout"]) {
      expect((await post(pfad, { headers: { origin: "https://evil.example" } })).status, pfad).toBe(403);
      expect((await post(pfad, { headers: { origin: "null" } })).status, pfad).toBe(403);
      expect((await post(pfad, { headers: { origin: "null", "sec-fetch-site": "cross-site" } })).status, pfad).toBe(403);
    }
  });

  it("Formular mit Origin null (Referrer-Policy no-referrer am Reverse Proxy) gilt, wenn der Browser same-origin meldet", async () => {
    const res = await post("/api/auth/logout", { headers: { origin: "null", "sec-fetch-site": "same-origin", "content-type": "application/x-www-form-urlencoded" }, body: "" });
    expect(res.status).toBe(303);
  });

  it("PIN, Bestätigung, Sitzung: Cookies HttpOnly, Ziel nur im Guide, kein Token im Browser", async () => {
    const pin = await melden(77, "?next=%2Fhilfe");
    expect(pin.status).toBe(200);
    expect(pin.headers.get("cache-control")).toContain("no-store");
    const { authUrl } = (await pin.json()) as { authUrl: string };
    expect(authUrl).toMatch(/^https:\/\/app\.plex\.tv\/auth#\?/);
    expect(new URLSearchParams(authUrl.split("#?")[1]).get("code")).toBe("pincode");
    const forward = new URL(new URLSearchParams(authUrl.split("#?")[1]).get("forwardUrl")!);
    expect(forward.origin + forward.pathname).toBe(`${BASIS}/login/fertig`);
    expect(forward.searchParams.get("next")).toBe("/hilfe");
    // Rücksprung-Schlüssel: zufällig, nie der PIN-Code
    expect(forward.searchParams.get("w")).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(forward.search).not.toContain("pincode");
    const pinCookie = setCookies(pin).find((c) => c.startsWith("foyer_pin="))!;
    expect(pinCookie).toMatch(/HttpOnly/i);
    expect(pinCookie).toMatch(/Path=\/api\/auth/);
    expect(pinCookie).toMatch(/SameSite=lax/i);

    // offener Redirect: next außerhalb des Guides wird verworfen
    const ok = await post(`/api/auth/pruefen?next=%2F%2Fevil.example&w=${forward.searchParams.get("w")}`, { headers: { cookie: wert([pinCookie], "foyer_pin")! } });
    const body = (await ok.json()) as { status: string; ziel: string };
    expect(body.status).toBe("ok");
    expect(body.ziel).toBe("/willkommen");
    const gesetzt = setCookies(ok);
    const sitzung = gesetzt.find((c) => c.startsWith("foyer_session="))!;
    expect(sitzung).toMatch(/HttpOnly/i);
    expect(sitzung).toMatch(/SameSite=lax/i);
    expect(sitzung).toMatch(/Secure/i);
    expect(sitzung).toMatch(/Max-Age=2592000/);
    expect(gesetzt.join("\n")).not.toContain("NUTZERTOKEN");
    expect(gesetzt.find((c) => c.startsWith("foyer_pin="))).toMatch(/Max-Age=0/);

    // Die neue Sitzung gilt; ein zweites Fenster ohne PIN bekommt dasselbe Ergebnis statt „abgelaufen“
    const s = wert(gesetzt, "foyer_session")!;
    expect(await (await fetch(BASIS, { headers: { cookie: s } })).text()).toContain("Abmelden");
    expect(await (await post("/api/auth/pruefen", { headers: { cookie: s } })).json()).toMatchObject({ status: "ok" });
  });

  it("Rücksprung in einem anderen Browser braucht eine Bestätigung vom eigenen Origin und gilt nur einmal", async () => {
    const pin = await melden(77);
    const { authUrl } = (await pin.json()) as { authUrl: string };
    const forward = new URL(new URLSearchParams(authUrl.split("#?")[1]).get("forwardUrl")!);
    const w = forward.searchParams.get("w")!;
    const seite = await fetch(forward);
    expect(seite.status).toBe(200);
    expect(setCookies(seite)).toEqual([]);
    expect(await seite.text()).not.toContain("NUTZERTOKEN");
    const abfrage = await post(`/api/auth/pruefen?w=${w}&bestaetigen=1`);
    expect(abfrage.headers.get("cache-control")).toContain("no-store");
    expect(await abfrage.json()).toEqual({ status: "bestaetigen", name: "Anna" });
    expect(setCookies(abfrage)).toEqual([]);
    const bestaetigen = (origin: string) => post("/api/auth/pruefen", {
      headers: { origin }, body: new URLSearchParams({ w, bestaetigen: "1" }),
    });
    const fremd = await bestaetigen("https://fremd.example");
    expect(fremd.status).toBe(403);
    expect(setCookies(fremd)).toEqual([]);
    const ok = await bestaetigen(BASIS);
    expect(await ok.json()).toMatchObject({ status: "ok", hier: true });
    const s = wert(setCookies(ok), "foyer_session")!;
    expect(await (await fetch(BASIS, { headers: { cookie: s } })).text()).toContain("Abmelden");
    // verbraucht: ein dritter Browser mit derselben Adresse bekommt nichts
    expect(await (await bestaetigen(BASIS)).json()).toEqual({ status: "abgelaufen" });
    expect(await (await post(`/api/auth/pruefen?w=${w}`)).json()).toEqual({ status: "abgelaufen" });
    // erfundener Schlüssel ebenso
    expect(await (await post(`/api/auth/pruefen?w=${"x".repeat(24)}`)).json()).toEqual({ status: "abgelaufen" });
    // /login/fertig nimmt nur gültige Schlüssel in die Seite
    expect(await (await fetch(`${BASIS}/login/fertig?w=%3Cscript%3E`)).text()).not.toContain("<script>");
  });

  it("Konto ohne Zugang zum Server: kein-zugang, keine Sitzung", async () => {
    const pin = await melden(78);
    const pinCookie = wert(setCookies(pin), "foyer_pin")!;
    const res = await post("/api/auth/pruefen", { headers: { cookie: pinCookie } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ status: "kein-zugang" });
    expect(setCookies(res).find((c) => c.startsWith("foyer_session="))).toMatch(/Max-Age=0/);
  });

  it("ohne PIN und ohne Sitzung: abgelaufen", async () => {
    expect(await (await post("/api/auth/pruefen")).json()).toEqual({ status: "abgelaufen" });
  });

  it("Abmelden löscht das Cookie; „auf allen Geräten“ macht auch kopierte Cookies ungültig", async () => {
    const pin = await melden(77);
    const ok = await post("/api/auth/pruefen", { headers: { cookie: wert(setCookies(pin), "foyer_pin")! } });
    const s = wert(setCookies(ok), "foyer_session")!;
    const aus = await post("/api/auth/logout", { headers: { cookie: s, "content-type": "application/x-www-form-urlencoded" }, body: "ueberall=1" });
    expect(aus.status).toBe(303);
    expect(setCookies(aus).find((c) => c.startsWith("foyer_session="))).toMatch(/Max-Age=0/);
    // Das alte Cookie (z. B. auf einem anderen Gerät oder gestohlen) gilt nicht mehr
    expect(await (await fetch(BASIS, { headers: { cookie: s } })).text()).not.toContain("Abmelden");
    for (const [pfad, status] of [["/hilfe/4k-hdr", 307], ["/api/live", 401], ["/onboarding/guide-start.webp", 404]] as const) {
      expect((await fetch(BASIS + pfad, { headers: { cookie: s, rsc: "1" }, redirect: "manual" })).status, pfad).toBe(status);
    }
  });
});

/**
 * Seerr und Uptime Kuma sind optional (docs/configuration.md): eine Instanz ohne beide (weder Zugang in der Umgebung noch Einträge in
 * foyer.yaml) zeigt keine ihrer Teile und läuft ohne Fehlerseite. Das Gegenstück mit beiden ist der Hauptserver oben.
 */
describe("Ohne Seerr und ohne Kuma", () => {
  let OHNE: string;
  const SEERR_SEITEN = HILFE.filter((h) => h.dienst === "seerr").map((h) => h.slug);
  let ohne: ChildProcess;
  const cookie = `foyer_session=${erzeugeSession({ p: 4242, n: "Testperson", l: [1, 2] }, process.env.FOYER_SESSION_SECRET!)}`;
  // Am Hauptserver hat ein früherer Test 4242 „auf allen Geräten“ abgemeldet; dort gilt 4243 (gleiche Bibliotheken 1 und 2)
  const cookieHaupt = `foyer_session=${erzeugeSession({ p: 4243, n: "Testperson", l: [1, 2] }, process.env.FOYER_SESSION_SECRET!)}`;
  const hole = async (basis: string, pfad: string) => {
    const res = await fetch(basis + pfad, { headers: { cookie: basis === BASIS ? cookieHaupt : cookie }, redirect: "manual" });
    return { status: res.status, text: await res.text() };
  };
  /** „Schritt 1 von 8“ steht mit Kommentaren zwischen den Teilen im HTML */
  const schritt = (text: string) => /Schritt\s*(?:<!-- -->)?\s*1\s*(?:<!-- -->)?\s*von\s*(?:<!-- -->)?\s*(\d+)/.exec(text)?.[1];

  beforeAll(async () => {
    const konfig = join(TESTORDNER, "ohne-dienste.yaml");
    writeFileSync(konfig, YAML_BIBLIOTHEKEN);
    ({ basis: OHNE, prozess: ohne } = await starteApp({
      PLEX_URL: sektionenUrl, FOYER_CONFIG: konfig, SEERR_URL: "", SEERR_KEY: "", KUMA_URL: "", KUMA_SLUG: "",
    }));
  });
  afterAll(() => ohne?.kill());

  it("Startseite, Bibliothek, Hilfe, Onboarding und Statistik laufen ohne Fehlerseite", async () => {
    for (const pfad of ["/", "/bibliothek", "/hilfe", "/willkommen", "/statistik", "/sammlungen", "/geraete", "/geraete/samsung"]) {
      const { status, text } = await hole(OHNE, pfad);
      expect(status, pfad).toBe(200);
      expect(text, pfad).toContain("Abmelden");
      expect(text, pfad).not.toContain("Hier ist etwas schiefgegangen");
    }
  });

  it("nirgends Seerr oder Status: Startseite, Fußzeile, Kontomenü, Bibliothek, Hilfe-Übersicht, Suchindex", async () => {
    const start = (await hole(OHNE, "/")).text;
    for (const re of [/id="status"/, /Zuletzt gewünscht/, /fuss-dienste/, /Alle Dienste laufen/, /Status gerade nicht abrufbar/, /marken\/seerr/]) expect(start, String(re)).not.toMatch(re);
    expect((await hole(OHNE, "/bibliothek")).text).not.toMatch(/So kommt Neues in die Bibliothek|Wunsch abschicken|marken\/seerr/);
    const hilfe = (await hole(OHNE, "/hilfe")).text;
    expect(hilfe).not.toMatch(/stpill|Alle Dienste laufen/);
    for (const slug of SEERR_SEITEN) expect(hilfe, slug).not.toContain(`/hilfe/${slug}`);
    // der Suchindex (steckt im HTML) kennt keine Seerr-Seiten und keinen Eintrag „Filme und Serien wünschen“
    for (const slug of SEERR_SEITEN) expect(start, slug).not.toContain(`/hilfe/${slug}`);
    expect(start).not.toContain("Filme und Serien wünschen");
  });

  it("Seerr-Hilfeseiten: Direktaufruf 404, die übrigen verweisen nicht auf sie", async () => {
    for (const slug of SEERR_SEITEN) expect((await hole(OHNE, `/hilfe/${slug}`)).status, slug).toBe(404);
    const welche = await hole(OHNE, "/hilfe/welche-bibliothek");
    expect(welche.status).toBe(200);
    expect(welche.text).not.toContain("/hilfe/seerr-wuenschen");
    const fehlen = await hole(OHNE, "/hilfe/bibliotheken-fehlen");
    expect(fehlen.status).toBe(200);
    expect(fehlen.text).not.toContain("/hilfe/wunsch-kommt-nicht-an");
    // mit Seerr (Hauptserver) stehen beide Verweise da
    expect((await hole(BASIS, "/hilfe/welche-bibliothek")).text).toContain("/hilfe/seerr-wuenschen");
    expect((await hole(BASIS, "/hilfe/bibliotheken-fehlen")).text).toContain("/hilfe/wunsch-kommt-nicht-an");
    for (const slug of SEERR_SEITEN) expect((await hole(BASIS, `/hilfe/${slug}`)).status, `${slug} mit Seerr`).toBe(200);
  });

  it("Hilfeseiten ohne Dienst: ohne Kuma kein Verweis auf den Status, ohne Seerr keine Erwähnung", async () => {
    const uebrige = HILFE.filter((h) => !h.dienst).map((h) => h.slug);
    for (const slug of uebrige) {
      const { status, text } = await hole(OHNE, `/hilfe/${slug}`);
      expect(status, slug).toBe(200);
      expect(text, `${slug} verweist auf den Status`).not.toContain("/#status");
      expect(text, `${slug} nennt Seerr`).not.toMatch(/\bSeerr\b/);
    }
  });

  it("Onboarding: ohne Seerr ein Schritt weniger, mit Seerr unverändert", async () => {
    const ohneSeerr = (await hole(OHNE, "/willkommen")).text;
    expect(schritt(ohneSeerr)).toBe("8");
    expect(ohneSeerr).not.toMatch(/Was fehlt, wünschst du dir in Seerr/);
    const mitSeerr = (await hole(BASIS, "/willkommen")).text;
    expect(schritt(mitSeerr)).toBe("9");
    expect(mitSeerr).toMatch(/Was fehlt, wünschst du dir in Seerr/);
  });

  it("Wunschposter: immer 404, kein Abruf bei Seerr", async () => {
    for (const pfad of ["/wunschbild/kTOeFV92c3QHJ3bEkT660P7BcWN.jpg", "/wunschbild/..%2Fapi"]) {
      const res = await fetch(OHNE + pfad, { headers: { cookie } });
      expect(res.status, pfad).toBe(404);
      expect(res.headers.get("cache-control")).toContain("no-store");
    }
  });
});
