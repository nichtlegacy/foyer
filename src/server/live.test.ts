import { describe, expect, it } from "vitest";
import { liveFuer } from "./live";
import type { Session } from "./session";
import { DE } from "@/i18n/test-sprache";
import { KEIN_FILTER } from "@/lib/inhaltsfilter";
import { streamsAus } from "./verwaltung-server";

const sitzung: Session = { plexId: 7, name: "Ich", thumb: "", libs: [1, 2], admin: false, filter: KEIN_FILTER };
const roh = (o: object) => ({
  user_id: "9", friendly_name: "Fremde Person", media_type: "movie", title: "Film", year: "2012", rating_key: "100", section_id: "1", library_name: "Filme",
  product: "Plex for Apple TV", platform: "tvOS", player: "Wohnzimmer von Anna", transcode_decision: "direct play", video_dynamic_range: "SDR",
  video_full_resolution: "2160p", stream_video_full_resolution: "2160p", view_offset: "1000", duration: "5000", state: "playing", ip_address: "203.0.113.77", product_version: "8.45.1", ...o,
});

describe("Gerade läuft", () => {
  const j = streamsAus({
    sessions: [
      roh({}),
      roh({ user_id: "7", rating_key: "200", title: "Mein Film", transcode_decision: "transcode", video_full_resolution: "1080p", stream_video_full_resolution: "720p", state: "paused" }),
      roh({ section_id: "16", title: "Geheim", library_name: "Anime - Archiv" }),
    ],
  }, DE);
  const l = liveFuer(sitzung, j.streams, 0);

  it("ohne Namen und Gerätenamen, nur Marke", () => {
    expect(JSON.stringify(l)).not.toMatch(/Fremde Person|Wohnzimmer|Anna|203\.0\.113|8\.45/);
    expect(l.streams.map((x) => x.geraet)).toEqual(["Apple TV", "Apple TV", "Apple TV"]);
  });

  it("liveFuer bildet alle übergebenen Streams ab (die Auswahl trifft sichtbareStreams, siehe live-sicht.test.ts)", () => {
    expect(l.streams.map((x) => x.titel)).toEqual(["Mein Film", "Film", "Geheim"]);
    expect(l.streams[2]).toMatchObject({ poster: "/img/100/poster?w=300", du: false });
  });

  it("der eigene Stream zuerst, mit Auflösung der Quelle und Umwandlung", () => {
    expect(l.streams[0]).toMatchObject({ titel: "Mein Film", du: true, original: false, pausiert: true, aufloesung: "1080p", poster: "/img/200/poster?w=300" });
    expect(l.streams[1]).toMatchObject({ titel: "Film", du: false, original: true, aufloesung: "4K" });
  });
});
