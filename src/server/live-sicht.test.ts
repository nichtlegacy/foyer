import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DE } from "@/i18n/test-sprache";
import { liveFrei, type BibliothekInfo } from "@/lib/bibliotheken";
import { KEIN_FILTER, parseFilter } from "@/lib/inhaltsfilter";
import { bildAntwort, type BildAnfrage, type BildDeps } from "./bilder-kern";
import type { Meta } from "./plex";
import type { Session } from "./session";

/**
 * „Gerade läuft“ und die Bildfreigabe laufender Titel (docs/security-design.md → Visibility per page ("Gerade läuft")). Standard: nur Streams, deren Titel die
 * Person auch sonst sehen dürfte (Bibliothek freigegeben, nicht ausgeblendet, Inhaltsfilter), und der Bild-Proxy gibt dafür nichts
 * Besonderes frei. Mit `live.alleStreams: true` alle Streams und alle Bilder laufender Titel. Quellen gemockt, die Regeln echt.
 */
let alleStreams = false;
let anzeigen = true;
/** Abrufe bei Tautulli und Plex: bei ausgeschalteter Anzeige darf es keine geben */
let abrufe = 0;
let filterAktiv = true;
let bibliothekenGesperrt = false;
let ausblendenKonfiguriert = false;
let tautulliAus = false;
vi.mock("./instanz", () => ({ instanz: () => ({ live: { anzeigen, alleStreams }, bibliotheken: ausblendenKonfiguriert ? [{ name: "Noch nicht in der Liste", ausblenden: true }] : [], ...(bibliothekenGesperrt && { gesperrt: { bibliotheken: true, sammlungen: false } }) }) }));

const info = (id: number, o: Partial<BibliothekInfo> = {}): BibliothekInfo => ({ id, name: `B${id}`, typ: "movie", standard: false, karussell: true, zuletzt: true, ausblenden: false, merkmale: [], ...o });
const INFOS = [info(1), info(2, { typ: "show" }), info(5), info(16, { ausblenden: true })];
/** Wann welche Quelle gefragt wurde bzw. geantwortet hat */
const reihenfolge: string[] = [];
vi.mock("./bibliotheken", () => ({ bibliothekenInfo: async () => (abrufe++, reihenfolge.push("plex gefragt"), INFOS) }));

/** Der Inhaltsfilter der Person verbirgt den Titel 300 (wie ein Label) */
vi.mock("./sichtbarkeit", () => ({
  sichtVon: async () => (abrufe++, { aktiv: filterAktiv, titel: () => true, inBibliothek: (b: number | null, rk: string | number) => b !== null && !(filterAktiv && String(rk) === "300") }),
}));

const roh = (o: object) => ({
  user_id: "9", friendly_name: "Fremde Person", media_type: "movie", title: "Film", year: "2012", rating_key: "100", section_id: "1", library_name: "Filme",
  product: "Plex for Apple TV", platform: "tvOS", player: "Wohnzimmer von Anna", transcode_decision: "direct play", video_dynamic_range: "SDR",
  video_full_resolution: "1080p", stream_video_full_resolution: "1080p", view_offset: "1000", duration: "5000", state: "playing", ip_address: "203.0.113.77", ...o,
});
/** Je Stream: wo er liegt und warum er (nicht) angezeigt wird */
const SESSIONS = [
  roh({ title: "Sichtbar", rating_key: "100", section_id: "1" }),
  roh({ title: "Fremde Bibliothek", rating_key: "101", section_id: "5" }),
  roh({ title: "Ausgeblendet", rating_key: "102", section_id: "16" }),
  roh({ title: "Filter", rating_key: "300", section_id: "1" }),
  roh({ title: "Ohne Bibliothek", rating_key: "103", section_id: null }),
  roh({ title: "Ohne Titelschlüssel", rating_key: null, section_id: "1" }),
  roh({ title: "Meiner", user_id: "7", rating_key: "200", section_id: "2" }),
];
vi.mock("./verwaltung-server", async (orig) => {
  const echt = await orig<typeof import("./verwaltung-server")>();
  // Wie cache.ts: bei einem Ausfall von Tautulli gibt es den letzten Stand nur ohne `streng`
  return {
    ...echt,
    aktiveStreams: async (streng = false) => {
      abrufe++;
      await new Promise((r) => setTimeout(r, 0));
      reihenfolge.push("tautulli fertig");
      return tautulliAus && streng ? null : echt.streamsAus({ sessions: SESSIONS }, DE);
    },
  };
});

const { live, laeuftGerade, sichtbareStreams } = await import("./live");

const sitzung = (libs: number[], filter = KEIN_FILTER): Session => ({ plexId: 7, name: "Ich", thumb: "", libs, admin: false, filter });
const titel = async (libs: number[]) => (await live(sitzung(libs)))?.streams.map((x) => x.titel);

beforeEach(() => {
  alleStreams = false;
  anzeigen = true;
  abrufe = 0;
  filterAktiv = true;
  bibliothekenGesperrt = false;
  ausblendenKonfiguriert = false;
  tautulliAus = false;
  reihenfolge.length = 0;
});

describe("Gerade läuft: ausgeschaltet (live.anzeigen: false)", () => {
  it("keine Streams und kein Abruf bei Tautulli oder Plex, im Standard und mit alleStreams", async () => {
    anzeigen = false;
    for (const alle of [false, true]) {
      alleStreams = alle;
      expect(await live(sitzung([1, 2]))).toBeNull();
      expect(await live(sitzung([]))).toBeNull();
    }
    expect(abrufe).toBe(0);
  });

  it("der Bild-Proxy bekommt keine Live-Freigabe, auch nicht mit alleStreams: der laufende Titel braucht die normale Prüfung", async () => {
    anzeigen = false;
    alleStreams = true;
    expect(await laeuftGerade("101")).toBe(false);
    expect(await laeuftGerade("100")).toBe(false);
    expect(abrufe).toBe(0);
  });
});

describe("Gerade läuft: Standard", () => {
  it("nur Titel, die die Person auch sonst sieht: Bibliothek freigegeben, nicht ausgeblendet, Filter lässt durch", async () => {
    // eigener Stream zuerst; Bibliothek 5 nicht freigegeben, 16 ausgeblendet, Titel 300 vom Filter verborgen,
    // ohne Bibliothek und (bei aktivem Filter) ohne Titelschlüssel nicht prüfbar → nicht gezeigt
    expect(await titel([1, 2, 16])).toEqual(["Meiner", "Sichtbar"]);
  });
  it("ohne Inhaltsfilter genügt Bibliothek und Ausblenden; ein Stream ohne Titelschlüssel ist dann sichtbar", async () => {
    filterAktiv = false;
    expect(await titel([1, 2, 16])).toEqual(["Meiner", "Sichtbar", "Filter", "Ohne Titelschlüssel"]);
  });
  it("nur eigene Bibliotheken: ohne Freigabe nichts, Bibliothek 5 nur mit Freigabe", async () => {
    expect(await titel([])).toEqual([]);
    expect(await titel([5])).toEqual(["Fremde Bibliothek"]);
    expect(await titel([2])).toEqual(["Meiner"]);
  });
  it("auch hier nie Namen, Gerätenamen oder Adressen", async () => {
    const l = await live(sitzung([1, 2, 5]));
    expect(JSON.stringify(l)).not.toMatch(/Fremde Person|Wohnzimmer|Anna|203\.0\.113/);
  });
  it("sichtbareStreams: die reine Regel; ohne Bibliotheken oder ohne Freigabe nichts", async () => {
    const { streamsAus } = await import("./verwaltung-server");
    const streams = streamsAus({ sessions: SESSIONS }, DE).streams;
    const alles = { aktiv: false, titel: () => true, inBibliothek: () => true };
    expect(sichtbareStreams(streams, [], [1, 2, 5, 16], alles)).toEqual([]);
    expect(sichtbareStreams(streams, INFOS, [], alles)).toEqual([]);
    expect(sichtbareStreams(streams, INFOS, [1, 2, 5, 16], alles).map((x) => x.titel)).not.toContain("Ausgeblendet");
  });
  it("Plex nicht auswertbar: nichts gezeigt, kein Fehler", async () => {
    vi.resetModules();
    vi.doMock("./bibliotheken", () => ({ bibliothekenInfo: async () => null }));
    const { live: ohnePlex } = await import("./live");
    expect(await ohnePlex(sitzung([1, 2]))).toBeNull();
    vi.doMock("./bibliotheken", () => ({ bibliothekenInfo: async () => INFOS }));
    vi.doMock("./sichtbarkeit", () => ({ sichtVon: async () => { throw new Error("Filter nicht auswertbar"); } }));
    const { live: ohneFilter } = await import("./live");
    expect(await ohneFilter(sitzung([1, 2]))).toBeNull();
    vi.doUnmock("./sichtbarkeit");
    vi.doUnmock("./bibliotheken");
  });
});

describe("Gerade läuft: live.alleStreams", () => {
  it("alle Streams des Servers, unabhängig von Bibliotheken und Filter, nur nicht die aus ausgeblendeten Bibliotheken; ist etwas ausgeblendet, auch keine ohne zuordenbare Bibliothek", async () => {
    alleStreams = true;
    // INFOS enthält eine ausgeblendete Bibliothek: „Ohne Bibliothek“ könnte aus ihr stammen und fällt weg
    expect(await titel([])).toEqual(["Meiner", "Sichtbar", "Fremde Bibliothek", "Filter", "Ohne Titelschlüssel"]);
  });
  it("Plex nicht auswertbar: ohne die Liste der Bibliotheken lässt sich Ausgeblendetes nicht ausschließen, nichts wird gezeigt", async () => {
    alleStreams = true;
    vi.resetModules();
    vi.doMock("./bibliotheken", () => ({ bibliothekenInfo: async () => null }));
    const { live: ohnePlex, laeuftGerade: laeuft } = await import("./live");
    expect(await ohnePlex(sitzung([1]))).toBeNull();
    expect(await laeuft("100")).toBe(false);
    vi.doUnmock("./bibliotheken");
  });
});

describe("Gerade läuft: live.alleStreams, Alter der Freigabe", () => {
  it("die Bibliotheken werden erst nach Tautullis Antwort geholt: gleichzeitig geholt wäre ihr Stand beim Filtern um Tautullis Antwortzeit älter als 30 s", async () => {
    alleStreams = true;
    await live(sitzung([1]));
    expect(reihenfolge).toEqual(["tautulli fertig", "plex gefragt"]);
    reihenfolge.length = 0;
    await laeuftGerade("100");
    expect(reihenfolge).toEqual(["tautulli fertig", "plex gefragt"]);
  });
});

describe("Gerade läuft: Einstellung ändert sich während einer Anfrage", () => {
  it("abgeschaltet, während die Quellen noch antworten: die laufende Anfrage zeigt nichts und gibt kein Bild frei", async () => {
    alleStreams = true;
    const anzeige = live(sitzung([1]));
    const bild = laeuftGerade("101");
    anzeigen = false;
    expect(await anzeige).toBeNull();
    expect(await bild).toBe(false);
  });

  it("alleStreams während der Anfrage abgeschaltet: keine Titel aus fremden Bibliotheken mehr, die Anfrage bleibt leer", async () => {
    alleStreams = true;
    const anzeige = live(sitzung([1]));
    const bild = laeuftGerade("101");
    alleStreams = false;
    expect(await anzeige).toBeNull();
    expect(await bild).toBe(false);
  });
});

describe("Gerade läuft: Tautulli antwortet nicht", () => {
  it("der letzte Stand zählt nicht: nichts wird gezeigt und kein Bild freigegeben, sonst bliebe ein inzwischen beendeter Stream stehen", async () => {
    tautulliAus = true;
    expect(await live(sitzung([1, 2]))).toBeNull();
    alleStreams = true;
    expect(await live(sitzung([]))).toBeNull();
    expect(await laeuftGerade("100")).toBe(false);
    tautulliAus = false;
    expect(await laeuftGerade("100")).toBeTruthy();
  });
});

describe("Gerade läuft: gespeicherte Bibliotheksliste ungültig (fail closed)", () => {
  it("auch mit live.alleStreams keine Streams, auch keine ohne zuordenbare Bibliothek, und kein Bild", async () => {
    alleStreams = true;
    bibliothekenGesperrt = true;
    expect(await titel([1, 2, 5])).toEqual([]);
    expect(await laeuftGerade("100")).toBe(false);
    expect(await laeuftGerade("103")).toBe(false);
  });
  it("ohneAusgeblendete: gesperrt lässt nichts durch; Streams ohne Bibliothek bleiben nur, solange nichts ausgeblendet ist", async () => {
    const { ohneAusgeblendete } = await import("./live");
    const { streamsAus } = await import("./verwaltung-server");
    const streams = streamsAus({ sessions: SESSIONS }, DE).streams;
    expect(ohneAusgeblendete(streams, liveFrei(INFOS, true))).toEqual([]);
    expect(ohneAusgeblendete(streams, liveFrei(INFOS)).map((x) => x.titel)).not.toContain("Ohne Bibliothek");
    expect(ohneAusgeblendete(streams, liveFrei(INFOS.filter((b) => !b.ausblenden))).map((x) => x.titel)).toContain("Ohne Bibliothek");
  });
});

describe("Gerade läuft: live.alleStreams und eine Bibliothek, die Foyer nicht kennt", () => {
  // Die ausgeblendete Bibliothek wurde in Plex neu angelegt (neue ID 77), die Liste hier ist noch die alte
  const NEU = roh({ title: "Aus neuer Bibliothek", rating_key: "777", section_id: "77" });
  it("liveFrei: ist etwas ausgeblendet, zählt nur, was sicher einer bekannten, nicht ausgeblendeten Bibliothek gehört", async () => {
    const { ohneAusgeblendete } = await import("./live");
    const { streamsAus } = await import("./verwaltung-server");
    const streams = streamsAus({ sessions: [...SESSIONS, NEU] }, DE).streams;
    expect([...liveFrei(INFOS)!]).toEqual([1, 2, 5]);
    expect(ohneAusgeblendete(streams, liveFrei(INFOS)).map((x) => x.titel)).not.toContain("Aus neuer Bibliothek");
    // nichts ausgeblendet: keine Einschränkung
    const offen = INFOS.filter((b) => !b.ausblenden);
    expect(liveFrei(offen)).toBeNull();
    expect(ohneAusgeblendete(streams, liveFrei(offen)).map((x) => x.titel)).toContain("Aus neuer Bibliothek");
    // nur in der Konfiguration ausgeblendet (die Bibliothek fehlt noch in der Liste aus Plex): dieselbe Positivliste
    expect([...liveFrei(offen, false, true)!]).toEqual([1, 2, 5]);
    expect(ohneAusgeblendete(streams, liveFrei(offen, false, true)).map((x) => x.titel)).not.toContain("Aus neuer Bibliothek");
  });
  it("live und Bild-Freigabe: die Ausblendung aus der Konfiguration greift, auch wenn die Liste aus Plex die Bibliothek noch nicht kennt", async () => {
    alleStreams = true;
    ausblendenKonfiguriert = true;
    vi.resetModules();
    vi.doMock("./bibliotheken", () => ({ bibliothekenInfo: async () => INFOS.filter((b) => !b.ausblenden) }));
    const { live: l, laeuftGerade: laeuft } = await import("./live");
    // „Ohne Bibliothek“ (103) lässt sich nicht zuordnen und fällt weg, obwohl in der Liste aus Plex nichts ausgeblendet ist
    expect((await l(sitzung([])))?.streams.map((x) => x.titel)).toEqual(["Meiner", "Sichtbar", "Fremde Bibliothek", "Filter", "Ohne Titelschlüssel"]);
    expect(await laeuft("103")).toBe(false);
    expect(await laeuft("102")).toBe(false); // Bibliothek 16 steht nicht mehr in der Liste
    expect(await laeuft("100")).toBeTruthy();
    vi.doUnmock("./bibliotheken");
  });
  it("in Plex auf den Namen einer ausgeblendeten Bibliothek umbenannt: es zählt der frische Stand aus Plex, nicht der bis zu 1 h alte; ohne frischen Stand nichts", async () => {
    alleStreams = true;
    ausblendenKonfiguriert = true;
    // alter Stand: Bibliothek 1 sichtbar; frisch: sie trägt jetzt den ausgeblendeten Namen
    const alt = INFOS.filter((b) => !b.ausblenden);
    let frischerStand: BibliothekInfo[] | null = alt.map((b) => (b.id === 1 ? { ...b, ausblenden: true } : b));
    const gefragt: boolean[] = [];
    vi.resetModules();
    vi.doMock("./bibliotheken", () => ({ bibliothekenInfo: async (frisch = false) => (gefragt.push(frisch), frisch ? frischerStand : alt) }));
    const { live: l, laeuftGerade: laeuft } = await import("./live");
    expect((await l(sitzung([])))?.streams.map((x) => x.titel)).toEqual(["Meiner", "Fremde Bibliothek"]);
    expect(await laeuft("100")).toBe(false);
    expect(await laeuft("101")).toBeTruthy();
    expect(gefragt.every(Boolean)).toBe(true);
    // Plex liefert keinen frischen Stand: nichts wird gezeigt, kein Bild
    frischerStand = null;
    expect(await l(sitzung([]))).toBeNull();
    expect(await laeuft("101")).toBe(false);
    // ohne Ausblendung genügt der übliche Stand
    ausblendenKonfiguriert = false;
    gefragt.length = 0;
    expect((await l(sitzung([])))?.streams).toHaveLength(SESSIONS.length);
    expect(gefragt).toEqual([false]);
    vi.doUnmock("./bibliotheken");
  });
});

describe("Bild-Proxy für laufende Titel", () => {
  let dir: string;
  const hole = vi.fn<BildDeps["hole"]>();
  /** Plex kennt jeden dieser Titel; die Bibliothek steht je Titel fest */
  const BIB: Record<string, number> = { "100": 1, "101": 5, "102": 16, "300": 1, "200": 2, "999": 5 };
  const meta = (k: string): Meta | null => (BIB[k] ? ({ bibliothek: BIB[k], typ: "movie", titelKey: k, anzahl: null, titel: `T${k}`, jahr: 2020, summary: null, thumb: `/library/metadata/${k}/thumb/1`, art: `/library/metadata/${k}/art/1`, bewertungen: [] } as Meta) : null);
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "foyer-live-bild-"));
    hole.mockReset().mockImplementation(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }));
  });
  /** Dieselbe Verdrahtung wie in bilder.ts: `laeuft` ist laeuftGerade aus live.ts, der Filter verbirgt Titel 300 */
  const status = async (ratingKey: string, libs: number[], filter = { ...KEIN_FILTER, movie: parseFilter("label!=4K") }) => {
    const a: BildAnfrage = { ratingKey, art: "poster", w: "300", libs, filter };
    const d: BildDeps = { meta: async (k) => meta(k), verborgen: async (m) => m.titelKey === "300", laeuft: laeuftGerade, hole, cacheDir: dir, cacheMaxBytes: 1024 * 1024 };
    return (await bildAntwort(a, d)).status;
  };

  it("live.alleStreams während des Abrufs bei Plex abgeschaltet: das nur live freigegebene Bild geht nicht mehr hinaus, ein regulär sichtbares schon", async () => {
    alleStreams = true;
    hole.mockImplementation(async () => {
      alleStreams = false;
      return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } });
    });
    expect(await status("101", [1, 2])).toBe(404); // Bibliothek 5 nicht freigegeben: nur über die Live-Freigabe
    alleStreams = true;
    expect(await status("100", [1, 2])).toBe(200); // Bibliothek 1 freigegeben: unabhängig von der Live-Freigabe
  });

  it("ohne eigene Bibliotheken, während des Metadaten-Abrufs abgeschaltet: auch keine Bestätigung des alten Bilds per ETag (kein 304)", async () => {
    alleStreams = true;
    const anfrage = (ifNoneMatch?: string): BildAnfrage => ({ ratingKey: "101", art: "poster", w: "300", libs: [], filter: KEIN_FILTER, ifNoneMatch });
    const deps = (nachMeta: () => void): BildDeps => ({ meta: async (k) => (nachMeta(), meta(k)), verborgen: async () => false, laeuft: laeuftGerade, hole, cacheDir: dir, cacheMaxBytes: 1024 * 1024 });
    const erste = await bildAntwort(anfrage(), deps(() => {}));
    expect(erste.status).toBe(200);
    const etag = erste.headers.get("etag")!;
    expect((await bildAntwort(anfrage(etag), deps(() => {}))).status).toBe(304);
    expect((await bildAntwort(anfrage(etag), deps(() => (alleStreams = false)))).status).toBe(404);
  });

  it("Standard: laufende Titel bekommen kein Bild über die Anzeige hinaus, nur die normale Prüfung (Bibliothek, Filter)", async () => {
    expect(await laeuftGerade("100")).toBe(false);
    const libs = [1, 2];
    expect(await status("100", libs)).toBe(200); // sichtbar: normale Prüfung
    expect(await status("200", libs)).toBe(200);
    expect(await status("101", libs)).toBe(404); // läuft, liegt aber in einer Bibliothek ohne Freigabe
    expect(await status("102", libs)).toBe(404);
    expect(await status("300", libs)).toBe(404); // läuft, Inhaltsfilter verbirgt ihn
    expect(await status("999", libs)).toBe(404); // läuft nicht
  });

  it("Anzeige aus, auch mit alleStreams: keine Live-Freigabe, fremde Bibliothek und Filter bleiben 404, die normale Prüfung bleibt", async () => {
    anzeigen = false;
    alleStreams = true;
    const libs = [1, 2];
    expect(await status("101", libs)).toBe(404);
    expect(await status("300", libs)).toBe(404);
    expect(await status("100", [])).toBe(404); // ohne sichtbare Bibliothek hilft der laufende Titel nicht mehr
    expect(await status("100", libs)).toBe(200); // regulär freigegeben
    expect(await status("200", libs)).toBe(200);
  });

  it("Standard: was die Anzeige nicht zeigt, bekommt auch kein Bild (alle Streams der Fixtures gegen die Sitzung)", async () => {
    const libs = [1, 2];
    const angezeigt = new Set((await live(sitzung(libs)))!.streams.map((x) => x.poster?.split("/")[2]));
    for (const rk of Object.keys(BIB)) if (!angezeigt.has(rk)) expect(await status(rk, libs), `Titel ${rk}`).toBe(404);
  });

  it("live.alleStreams: Bilder laufender Titel für jede angemeldete Person, auch aus fremden Bibliotheken und trotz Filter; Unbeteiligtes nie", async () => {
    alleStreams = true;
    const libs = [2];
    expect(await laeuftGerade("101")).toMatchObject({ frei: new Set([1, 2, 5]) });
    expect(await laeuftGerade("999")).toBe(false);
    expect(await status("101", libs)).toBe(200);
    expect(await status("300", libs)).toBe(200);
    expect(await status("100", [])).toBe(200); // keine sichtbare Bibliothek, aber der Titel läuft
    expect(await status("999", libs)).toBe(404);
  });

  it("live.alleStreams: Ausblenden schlägt die Live-Freigabe, auch mit vorgewärmtem Bild und altem ETag (kein 304)", async () => {
    alleStreams = true;
    // Bibliothek 16 ist ausgeblendet: Titel 102 läuft, bekommt aber keine Freigabe, und die normale Prüfung (Bibliothek nicht in libs) greift
    expect(await laeuftGerade("102")).toBe(false);
    expect(await status("102", [1, 2])).toBe(404);
    expect(await status("102", [])).toBe(404);
    // Bild vorgewärmt, ETag gemerkt: derselbe Titel liegt zuerst in einer sichtbaren Bibliothek ...
    BIB["102"] = 1;
    const a: BildAnfrage = { ratingKey: "102", art: "poster", w: "300", libs: [1], filter: KEIN_FILTER };
    const d: BildDeps = { meta: async (k) => meta(k), verborgen: async () => false, laeuft: laeuftGerade, hole, cacheDir: dir, cacheMaxBytes: 1024 * 1024 };
    const warm = await bildAntwort(a, d);
    expect(warm.status).toBe(200);
    const etag = warm.headers.get("etag")!;
    expect((await bildAntwort({ ...a, ifNoneMatch: etag }, d)).status).toBe(304);
    // ... und wird dann ausgeblendet (die Bibliothek wechselt): mit dem alten ETag gibt es weder 304 noch das Bild
    BIB["102"] = 16;
    expect((await bildAntwort({ ...a, ifNoneMatch: etag }, d)).status).toBe(404);
    expect((await bildAntwort({ ...a, libs: [], ifNoneMatch: etag }, d)).status).toBe(404);
  });
});
