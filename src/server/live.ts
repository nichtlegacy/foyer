import "server-only";
import { sichtbareVon, type BibliothekInfo } from "@/lib/bibliotheken";
import { alleStreamsAn } from "@/lib/live";
import type { Live, LiveStream } from "@/lib/typen";
import { bibliothekenInfo } from "./bibliotheken";
import { instanz } from "./instanz";
import { liveFreigabe, type LiveFreigabe } from "./live-freigabe";
import type { Session } from "./session";
import { sichtVon, type Sicht } from "./sichtbarkeit";
import { sprache } from "./sprache";
import { aktiveStreams, type ServerStream } from "./verwaltung-server";

/** „2160p“ heißt auf der Startseite „4K“, sonst die Auflösung der Quelle */
const aufloesung = (a: string) => {
  const quelle = a.split(" → ")[0];
  return /^(2160|4k)/i.test(quelle) ? "4K" : quelle;
};

/**
 * Laufende Streams für die Startseite (30 s, aus derselben Quelle wie die Verwaltung). Nie Namen, nie Gerätenamen (die heißen
 * oft wie ihre Besitzer). `alle` sind schon nach `sichtbareStreams` gefiltert: Standard nur Titel, die die Person auch sonst sieht.
 */
export function liveFuer(session: Session, alle: ServerStream[], stand = Date.now()): Live {
  const streams = alle.map(
    (x): LiveStream => ({
      id: `${x.poster ?? x.titel}-${x.marke}-${x.zusatz}`,
      titel: x.titel,
      serie: x.serie,
      zusatz: x.zusatz,
      poster: x.poster === null ? null : `/img/${x.poster}/poster?w=300`,
      hintergrund: x.poster === null ? null : `/img/${x.poster}/art?w=1280`,
      marke: x.marke,
      geraet: sprache().t.marken[x.marke],
      aufloesung: aufloesung(x.aufloesung),
      hdr: x.hdr,
      original: x.art !== "transcode",
      pausiert: x.pausiert,
      position: x.position,
      dauer: x.dauer,
      du: x.nutzerId === session.plexId,
    }),
  );
  // eigene zuerst, dann laufende vor pausierten
  streams.sort((a, b) => Number(b.du) - Number(a.du) || Number(a.pausiert) - Number(b.pausiert));
  return { streams, stand };
}

/**
 * Welche Streams die Person im Standard (`live.alleStreams: false`) sieht: nur Titel, die sie auch sonst sehen dürfte, also
 * Bibliothek freigegeben und nicht ausgeblendet, und der Inhaltsfilter lässt den Titel durch (dieselbe Prüfung wie bei Karussell,
 * Regalen und Statistik). Ein Stream ohne bekannte Bibliothek oder (bei aktivem Filter) ohne Titelschlüssel lässt sich nicht prüfen
 * und fällt weg.
 */
export function sichtbareStreams(streams: readonly ServerStream[], bibliotheken: readonly BibliothekInfo[], libs: readonly number[], sicht: Sicht): ServerStream[] {
  const erlaubt = new Set(sichtbareVon(bibliotheken, libs).map((b) => b.id));
  return streams.filter((x) => x.bibliothekId !== null && erlaubt.has(x.bibliothekId) && (x.poster === null ? !sicht.aktiv : sicht.inBibliothek(x.bibliothekId, x.poster)));
}

/**
 * Streams, die `live.alleStreams` zeigen darf (`frei` aus `liveFrei`, src/lib/bibliotheken.ts). Ein Stream ohne oder mit unbekannter Bibliothek bleibt nur, solange
 * nichts ausgeblendet ist. Das Bild prüft der Bild-Proxy zusätzlich gegen die Bibliothek aus Plex (bilder-kern.ts), falls Tautulli eine
 * veraltete Bibliothek meldet.
 */
export const ohneAusgeblendete = (streams: readonly ServerStream[], frei: ReadonlySet<number> | null): ServerStream[] =>
  frei === null ? [...streams] : streams.filter((x) => x.bibliothekId !== null && frei.has(x.bibliothekId));

/**
 * Laufende Streams der Startseite und von /api/live. Ist die Anzeige aus (`live.anzeigen: false`): null, ohne Tautulli oder Plex zu fragen. Mit `live.alleStreams: true` alle Streams des Servers außer denen aus ausgeblendeten
 * Bibliotheken, sonst nur die sichtbaren (`sichtbareStreams`). Ist etwas nicht abrufbar (Tautulli, Plex, Inhaltsfilter nicht
 * auswertbar): null, nichts wird gezeigt.
 */
export async function live(session: Session): Promise<Live | null> {
  const einstellung = instanz().live;
  if (!einstellung.anzeigen) return null;
  const r = await liveMit(session, einstellung.alleStreams);
  // Hat der Betreiber die Anzeige während der Abrufe abgeschaltet oder umgestellt, gilt das Ergebnis nicht mehr: nichts zeigen, der nächste Abruf rechnet neu
  const jetzt = instanz().live;
  return jetzt.anzeigen && jetzt.alleStreams === einstellung.alleStreams ? r : null;
}

async function liveMit(session: Session, alleStreams: boolean): Promise<Live | null> {
  const j = await aktiveStreams(true);
  if (!j) return null;
  if (alleStreams) {
    // Die Freigabe erst nach Tautulli holen, nicht gleichzeitig: sonst wäre ihr Stand beim Filtern um Tautullis Antwortzeit älter als die zugesagten 30 s
    const f = await liveFreigabe();
    return f ? liveFuer(session, ohneAusgeblendete(j.streams, f.frei), Date.now()) : null;
  }
  try {
    const [bibliotheken, sicht] = await Promise.all([bibliothekenInfo(), sichtVon(session)]);
    return bibliotheken ? liveFuer(session, sichtbareStreams(j.streams, bibliotheken, session.libs, sicht), Date.now()) : null;
  } catch {
    return null;
  }
}

/**
 * Gibt der Bild-Proxy dieses Bild frei, weil der Titel gerade läuft? Nur mit `live.anzeigen` und `live.alleStreams: true` und nur für Titel, die nicht in einer
 * ausgeblendeten Bibliothek laufen (Ausblenden schlägt die Live-Freigabe). Im Standard nie: dann gilt für
 * Poster und Hintergrund laufender Titel dieselbe Prüfung wie für alle Titel (Bibliothek der Sitzung, Inhaltsfilter), und die
 * Anzeige zeigt nur Streams, die diese Prüfung bestehen. Die Freigabe ist damit nie größer als die Anzeige. Zurück kommt die Freigabe
 * selbst, damit der Bild-Proxy die Bibliothek des Titels aus Plex gegen dieselbe Menge prüft.
 */
export async function laeuftGerade(ratingKey: string): Promise<LiveFreigabe | false> {
  if (!alleStreamsAn(instanz().live)) return false;
  // Reihenfolge wie in `live`: die Freigabe zuletzt, damit sie beim Prüfen höchstens 30 s alt ist
  const j = await aktiveStreams(true);
  const f = j && (await liveFreigabe());
  // Wie in `live`: wurde die Freigabe während der Abrufe abgeschaltet, gilt sie für diese Anfrage nicht mehr
  if (!alleStreamsAn(instanz().live)) return false;
  return !!j && !!f && ohneAusgeblendete(j.streams, f.frei).some((x) => x.poster !== null && String(x.poster) === ratingKey) && { ...f, gilt: () => alleStreamsAn(instanz().live) };
}
