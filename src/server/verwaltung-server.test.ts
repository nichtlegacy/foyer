import { describe, expect, it, vi } from "vitest";

import { DE } from "@/i18n/test-sprache";

vi.mock("server-only", () => ({}));
const { gruppiere, streamsAus, zugriffJe } = await import("./verwaltung-server");

describe("Verwaltung: Server und Bibliotheken", () => {
  it("gruppiert nach Art, Anime eigens, Musik zuletzt; leere Gruppen fallen weg, Reihenfolge der Liste bleibt", () => {
    const b = (id: number, typ: "movie" | "show" | "artist", merkmale: ("anime" | "4k")[] = []) => ({ id, typ, merkmale });
    const g = gruppiere([b(4, "artist"), b(2, "show"), b(11, "movie", ["4k"]), b(16, "show", ["anime"]), b(1, "movie")], DE.t);
    expect(g.map((x) => [x.name, x.bibliotheken.map((l) => l.id)])).toEqual([
      ["Filme", [11, 1]],
      ["Serien", [2]],
      ["Anime", [16]],
      ["Musik", [4]],
    ]);
    expect(gruppiere([b(1, "movie")], DE.t).map((x) => x.name)).toEqual(["Filme"]);
  });

  it("zählt Zugriff je Bibliothek, null heißt alle", () => {
    expect(zugriffJe([null, [1, 2], [2], []], 1)).toBe(2);
    expect(zugriffJe([null, [1, 2], [2], []], 7)).toBe(1);
  });

  it("übernimmt aus get_activity nur Anzeigewerte, ohne Mail; die IP nur für die Admin-Seite", () => {
    const j = streamsAus({
      total_bandwidth: "11867",
      sessions: [
        {
          user_id: 5, friendly_name: "a@b.de", email: "a@b.de", ip_address: "10.0.0.9", media_type: "episode", title: "Folge 4", full_title: "Les Vampires - Folge 4", grandparent_title: "Les Vampires",
          parent_media_index: "1", media_index: "4", rating_key: "11", grandparent_rating_key: "10", library_name: "Serien", product: "Plex for iOS", platform: "iOS", player: "iPhone",
          transcode_decision: "transcode", video_decision: "transcode", audio_decision: "copy", video_codec: "hevc", stream_video_codec: "h264", video_dynamic_range: "HDR", stream_video_dynamic_range: "SDR",
          audio_codec: "eac3", stream_audio_codec: "eac3", audio_channels: "6", stream_audio_channels: "6", transcode_hw_encoding: 1, subtitle_decision: "burn",
          video_full_resolution: "1080p", stream_video_full_resolution: "720p", view_offset: "60000", duration: "3000000", bandwidth: "8200", location: "wan", state: "paused", progress_percent: "43",
          bitrate: "9800", stream_bitrate: "4000", quality_profile: "4 Mbps 720p", container: "mkv", stream_container: "mpegts", product_version: "8.45", relayed: 0, secure: 1,
        },
      ],
    }, DE);
    expect(j.bandbreite).toBe(11867);
    expect(j.streams[0]).toEqual({
      person: "Nutzer 5", nutzerId: 5, bibliothekId: null, hdr: true, titel: "Folge 4", serie: "Les Vampires", zusatz: "S1 · F4", poster: 10, bibliothek: "Serien", marke: "ios", geraet: "iOS · iPhone", aufloesung: "1080p → 720p",
      bild: "HEVC · HDR → H.264 · SDR", ton: "Dolby Digital Plus 5.1", art: "transcode", bildArt: "transcode", tonArt: "copy", eingebrannt: true, hardware: true,
      fortschritt: 43, position: 60000, dauer: 3000000, pausiert: true, bandbreite: 8200, extern: true,
      bitrateQuelle: 9800, bitrateStream: 4000, profil: "4 Mbps 720p", container: "MKV → MPEGTS", app: "Plex for iOS 8.45", ip: "10.0.0.9", relay: false, sicher: true,
    });
    expect(JSON.stringify(j)).not.toMatch(/@/);
  });
});
