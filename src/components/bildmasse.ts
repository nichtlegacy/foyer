import "server-only";
import { closeSync, openSync, readSync } from "node:fs";
import { join, normalize, sep } from "node:path";

/**
 * Breite und Höhe eines WebP aus `public/` (nur die ersten 30 Bytes), damit Bildschirmfotos in Anleitungen ihren Platz
 * vor dem Laden haben und die Seite nicht springt. Ohne Ergebnis (fehlt, kein WebP) bleibt das Bild ohne Maße.
 */
const gemerkt = new Map<string, { width: number; height: number } | null>();

function lies(src: string) {
  const wurzel = join(process.cwd(), "public") + sep;
  const pfad = normalize(join(wurzel, src));
  if (!pfad.startsWith(wurzel) || !pfad.endsWith(".webp")) return null;
  const b = Buffer.alloc(30);
  const fd = openSync(pfad, "r");
  try {
    if (readSync(fd, b, 0, 30, 0) < 30 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WEBP") return null;
  } finally {
    closeSync(fd);
  }
  switch (b.toString("latin1", 12, 16)) {
    case "VP8 ": // verlustbehaftet
      return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    case "VP8L": // verlustfrei
      return { width: 1 + (b.readUInt16LE(21) & 0x3fff), height: 1 + ((b.readUInt32LE(22) >> 6) & 0x3fff) };
    case "VP8X": // erweitert (24 Bit je Maß)
      return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    default:
      return null;
  }
}

export function bildmasse(src: string) {
  if (!gemerkt.has(src)) {
    try {
      gemerkt.set(src, lies(src));
    } catch {
      gemerkt.set(src, null);
    }
  }
  return gemerkt.get(src)!;
}
