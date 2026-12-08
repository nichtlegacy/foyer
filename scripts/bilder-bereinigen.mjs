// Bereinigt die Bildschirmfotos in public/ (Zuschnitt, Abdeckung, Weichzeichner), damit keine echten Poster,
// Konten oder Titel zu sehen sind. Wiederholbar: Ausgangsbilder kommen immer aus dem Commit ORIGINAL, nicht aus
// dem Arbeitsverzeichnis. Aufruf: node scripts/bilder-bereinigen.mjs [Pfadteil]
// Schritte je Bild, in Reihenfolge:
//   crop   [links, oben, breite, höhe]               zuschneiden (danach beziehen sich Koordinaten auf den Zuschnitt)
//   fill   [x, y, b, h, [px, py]]                    mit der Farbe des Pixels (px, py) abdecken
//   blur   [x, y, b, h, sigma, weiche]               Bereich weichzeichnen, Rand auf `weiche` Pixel ausgeblendet
//   blurAll[sigma, [[x, y, b, h], …], weiche]        ganzes Bild weichzeichnen, die Bereiche bleiben scharf
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const sharp = createRequire(import.meta.url)("sharp");
const ORIGINAL = "623c97b";

const BILDER = {
  "anleitungen/android-tv/01-einstellungen": [["crop", 0, 0, 320, 900]],
  "anleitungen/iphone-ipad/01-menue": [["crop", 0, 0, 828, 284]],
  "anleitungen/android/01-menue-alt": [
    ["crop", 0, 0, 767, 1800],
    ["fill", 40, 165, 140, 145, [20, 330]], // Avatar
    ["fill", 30, 355, 280, 60, [20, 330]], // Kontoname
  ],
  "anleitungen/lg/01-einstellungen": [
    ["blur", 0, 330, 400, 460, 60, 60], // Avatar und E-Mail-Adresse
  ],
  "hilfe/bibliotheken-fehlen/02-anpinnen": [
    ["fill", 0, 0, 255, 58, [235, 45]], // Konto oben
    ["blur", 300, 60, 260, 260, 20], // Poster Live-TV und Titel
    ["blur", 340, 398, 220, 32, 20], // Poster unten
  ],
  "anleitungen/plezy/01-fernseher": [
    [
      "blurAll",
      40,
      [
        [0, 0, 105, 900], // Seitenleiste
        [1170, 10, 340, 90], // Symbole oben (ohne Avatar)
        [90, 424, 340, 58], // „Continue Watching“
        [90, 792, 440, 58], // „Recently Added …“
        [1510, 790, 70, 55],
      ],
      24,
    ],
  ],
  "anleitungen/plezy/03-handy": [
    [
      "blurAll",
      40,
      [
        [10, 25, 110, 60], // Uhrzeit
        [640, 25, 162, 60], // Statussymbole
        [10, 125, 215, 85], // „Discover“
        [405, 125, 170, 85], // Symbole oben (ohne Avatar)
        [190, 780, 422, 118], // Wiedergabeknopf
        [230, 990, 290, 80], // Seitenpunkte
        [10, 1075, 460, 80], // „Continue Watching“
        [10, 1445, 630, 80], // „Recently Added …“
        [0, 1590, 802, 210], // untere Leiste
      ],
      20,
    ],
  ],
  "hilfe/seerr-wuenschen/02-anfrage": [["blurAll", 24, [[893, 333, 407, 59]], 6]],
  "onboarding/seerr-anfrage": [["blurAll", 24, [[1058, 345, 542, 94]], 6]],
};

const nutzer = process.argv[2] ?? "";
for (const [name, schritte] of Object.entries(BILDER)) {
  if (!name.includes(nutzer)) continue;
  const pfad = `public/${name}.webp`;
  let bild = sharp(execFileSync("git", ["show", `${ORIGINAL}:${pfad}`], { maxBuffer: 1 << 28 }));
  for (const [art, ...a] of schritte) {
    const png = await bild.png().toBuffer();
    const { width: W, height: H } = await sharp(png).metadata();
    const raw = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const bereich = ([x, y, b, h]) => ({ left: Math.max(0, x), top: Math.max(0, y), width: Math.min(b, W - Math.max(0, x)), height: Math.min(h, H - Math.max(0, y)) });
    // Weichzeichnen mit Rand, damit die Kanten nicht dunkler werden
    const weich = async (r, sigma) => {
      const rand = Math.ceil(sigma * 3);
      const gross = bereich([r.left - rand, r.top - rand, r.width + 2 * rand, r.height + 2 * rand]);
      const unscharf = await sharp(png).extract(gross).blur(sigma).toBuffer();
      return sharp(unscharf).extract({ left: r.left - gross.left, top: r.top - gross.top, width: r.width, height: r.height }).toBuffer();
    };
    // Ausschnitt mit zum Rand hin ausgeblendetem Alpha (Weiche in Pixeln), damit keine Kästen sichtbar bleiben
    const weichkante = async (rgb, r, f) => {
      const { width: b, height: h } = r;
      const links = r.left > 0, oben = r.top > 0, rechts = r.left + b < W, unten = r.top + h < H;
      const alpha = Buffer.alloc(b * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < b; x++) {
          const d = Math.min(links ? x + 1 : Infinity, rechts ? b - x : Infinity, oben ? y + 1 : Infinity, unten ? h - y : Infinity);
          const t = f ? Math.min(1, d / f) : 1;
          alpha[y * b + x] = Math.round(255 * t * t * (3 - 2 * t));
        }
      const px = await sharp(rgb).removeAlpha().raw().toBuffer();
      const rgba = Buffer.alloc(b * h * 4);
      for (let i = 0; i < b * h; i++) {
        px.copy(rgba, i * 4, i * 3, i * 3 + 3);
        rgba[i * 4 + 3] = alpha[i];
      }
      return sharp(rgba, { raw: { width: b, height: h, channels: 4 } }).png().toBuffer();
    };
    if (art === "crop") {
      bild = sharp(png).extract(bereich(a));
    } else if (art === "fill") {
      const [x, y, b, h, [px, py]] = a;
      const i = (py * W + px) * raw.info.channels;
      const [r, g, bl] = raw.data.subarray(i, i + 3);
      const fl = await sharp({ create: { width: b, height: h, channels: 3, background: { r, g, b: bl } } }).png().toBuffer();
      bild = sharp(png).composite([{ input: fl, left: x, top: y }]);
    } else if (art === "blur") {
      const [x, y, b, h, sigma, f = 0] = a;
      const r = bereich([x, y, b, h]);
      bild = sharp(png).composite([{ input: await weichkante(await weich(r, sigma), r, f), left: r.left, top: r.top }]);
    } else if (art === "blurAll") {
      const [sigma, scharf, f = 10] = a;
      const teile = await Promise.all(
        scharf.map(async (s) => {
          const r = bereich(s);
          return { input: await weichkante(await sharp(png).extract(r).toBuffer(), r, f), left: r.left, top: r.top };
        }),
      );
      const alles = await sharp(png).blur(sigma).toBuffer();
      bild = sharp(alles).composite(teile);
    }
  }
  const aus = await bild.webp({ quality: 88 }).toBuffer();
  writeFileSync(pfad, aus);
  const m = await sharp(aus).metadata();
  console.log(`${name}: ${m.width}x${m.height}, ${aus.length} Bytes`);
}
