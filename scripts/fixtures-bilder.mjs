// Bilder der Testdaten (FOYER_DATA=fixtures) neu erzeugen: `node scripts/fixtures-bilder.mjs` (Netz nötig, nutzt `sharp` aus node_modules).
//
// Quelle sind ausschließlich frei lizenzierte Werke von Wikimedia Commons (gemeinfrei, CC0, CC BY, CC BY-SA). Das Skript fragt für jede
// Datei die Lizenz bei Commons ab und bricht ab, wenn sie nicht eindeutig frei ist. `node scripts/fixtures-bilder.mjs --lizenzen` gibt nur
// die Tabelle (Datei, Lizenz, Urheber) aus, aus der der Abschnitt „Test data images“ in NOTICE entsteht, und schreibt keine Bilder.
//
// Ergebnis in public/fixtures/ (das Verzeichnis wird vorher geleert):
//   p/<slug>.webp          Poster 300×450 (Titel aus WERKE; die JSON-Dateien verweisen darauf)
//   a/<slug>.webp          Hintergrund 1280×720 (nur die Titel in „Neu“)
//   sammlungen/<key>.webp  Sammlungs-Poster, Mosaik aus vier Postern der Bibliothek
//   statistik/<key>.webp   Poster der Statistik-Ranglisten (200×300)
//   regal-*.webp           neutrale Verläufe für ausgeblendete Bibliotheken (Konzerte, Heimvideos, …): erfundene Inhalte ohne Vorbild
//   avatar.webp            neutraler Avatar
// Die Titel in den JSON-Dateien müssen zu WERKE passen; fehlt einer, bricht das Skript ab.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import sharp from "sharp";

// slug, Titel wie in den Testdaten, Commons-Datei des Posters, optional Commons-Datei des Hintergrunds (nur für „Neu“).
// `fokus`: sharp-Position für den Zuschnitt (Standard: attention), wenn die Vorlage nicht im Format 2:3 vorliegt.
const WERKE = [
  // Blender Open Movies (CC BY)
  { slug: "sintel", titel: "Sintel", poster: "Sintel poster.jpg", art: "Sintel 1920x1080.png" },
  { slug: "big-buck-bunny", titel: "Big Buck Bunny", poster: "Big buck bunny poster big.jpg", art: "Big.Buck.Bunny.-.Landscape.png" },
  { slug: "tears-of-steel", titel: "Tears of Steel", poster: "Tos-poster.png", art: "Tears of Steel frame 01 2a.jpg" },
  { slug: "elephants-dream", titel: "Elephants Dream", poster: "ElephantsDreamPoster.jpg", art: "Elephants Dream - Emo and Proog.png" },
  { slug: "cosmos-laundromat", titel: "Cosmos Laundromat", poster: "CosmosLaundromatPoster.jpg", art: "Franck the caterpillar.jpg" },
  { slug: "coffee-run", titel: "Coffee Run", poster: "Coffee Run-movie poster.png", art: "Coffee Run - screenshot-Location 01 Outisde-Run 1-coffee.png" },
  { slug: "sprite-fright", titel: "Sprite Fright", poster: "Sprite Fright-movie poster.jpg", art: "Sprite Fright-concept art-group 02.jpg" },
  { slug: "spring", titel: "Spring", poster: "Spring2019AlphaPosterBlender.jpg" },
  { slug: "caminandes", titel: "Caminandes", poster: "Blender Foundation - Caminandes - Episode 3 - Llamigos - Cover thumbnail.png" },
  // Stummfilme und Klassiker (gemeinfrei)
  { slug: "metropolis", titel: "Metropolis", poster: "Metropolis (1926 US ad sheet - Paramount).jpg", art: "Metropolis (1927) - Hel.jpg" },
  { slug: "nosferatu", titel: "Nosferatu – Eine Symphonie des Grauens", poster: "Max Schreck as Count Orlok in Nosferatu – Eine Symphonie des Grauens (1922).jpg" },
  { slug: "caligari", titel: "Das Cabinet des Dr. Caligari", poster: "The Cabinet of Doctor Caligari Movie poster.jpg" },
  { slug: "der-general", titel: "Der General", poster: "The General (1926) - Movie Poster 2.png" },
  { slug: "sherlock-jr", titel: "Sherlock Jr.", poster: "Sherlock jr poster.jpg" },
  { slug: "the-kid", titel: "The Kid", poster: "The Kid (1921) poster.jpg" },
  { slug: "goldrausch", titel: "Goldrausch", poster: "Gold rush poster.jpg" },
  { slug: "nacht-der-lebenden-toten", titel: "Die Nacht der lebenden Toten", poster: "Night Of The Living Dead (1968) - Poster.jpg" },
  { slug: "his-girl-friday", titel: "His Girl Friday", poster: "His Girl Friday (1940 poster).jpg" },
  { slug: "plan-9", titel: "Plan 9 from Outer Space", poster: "Plan 9 from Outer Space, poster, gtfy.07034.jpg" },
  { slug: "charade", titel: "Charade", poster: "Charade (1963 poster).jpg" },
  { slug: "detour", titel: "Detour", poster: "Detour (poster).jpg" },
  { slug: "carnival-of-souls", titel: "Carnival of Souls", poster: "Carnival of Souls (1962 one-sheet poster).jpg" },
  { slug: "doa", titel: "D.O.A.", poster: "D.O.A. (1950 poster).jpg" },
  // Dokumentarfilme (gemeinfrei)
  { slug: "nanook", titel: "Nanook of the North", poster: "Nanook of the north.jpg" },
  { slug: "the-river", titel: "The River", poster: "Film Poster for \"The River\" - NARA - 95115895.jpg" },
  { slug: "grass", titel: "Grass", poster: "Grass 1925 film advertisement from the book - 25 Paramount Showman's Pictures (1925) (page 44 crop).jpg" },
  { slug: "mann-mit-der-kamera", titel: "Der Mann mit der Kamera", poster: "Man with a Movie Camera by Dziga Vertov.jpg" },
  { slug: "byrd-suedpol", titel: "With Byrd at the South Pole", poster: "With Byrd at the South Pole poster.jpg" },
  { slug: "silent-enemy", titel: "The Silent Enemy", poster: "The Silent Enemy (1930) poster.jpg" },
  // Serials und Reihen (gemeinfrei)
  { slug: "les-vampires", titel: "Les Vampires", poster: "Les Vampires - Tamagno.jpg" },
  { slug: "fantomas", titel: "Fantômas", poster: "Fantômas - Louis Feuillade (1913).jpg" },
  { slug: "judex", titel: "Judex", poster: "Cappiello affiche Judex 1916.jpg", fokus: "centre" },
  { slug: "perils-of-pauline", titel: "The Perils of Pauline", poster: "Perilsofpauline.jpg" },
  { slug: "flash-gordon", titel: "Flash Gordon", poster: "Flash Gordon (serial).jpg" },
  { slug: "phantom-empire", titel: "The Phantom Empire", poster: "Phantom-Empire-Poster-1935.jpg" },
  { slug: "radar-men", titel: "Radar Men from the Moon", poster: "Radarmen2.jpg" },
  { slug: "undersea-kingdom", titel: "Undersea Kingdom", poster: "Underseakingdomserial.jpg" },
  { slug: "zorro-rides-again", titel: "Zorro Rides Again", poster: "Zorroridesagain.jpg" },
  { slug: "the-lost-city", titel: "The Lost City", poster: "The Lost City FilmPoster.jpeg" },
  { slug: "kathlyn", titel: "The Adventures of Kathlyn", poster: "Adventures of Kathlyn poster.jpg" },
  { slug: "exploits-of-elaine", titel: "The Exploits of Elaine", poster: "Movie poster - The Exploits of Elaine - The Devil Worshippers (1914).jpg" },
  // Zeichentrick (gemeinfrei)
  { slug: "felix", titel: "Felix the Cat", poster: "Felix-the-Cat-poster.jpg", fokus: "centre" },
  { slug: "momotaro-shinpei", titel: "Momotarō – Umi no Shinpei", poster: "Momotaro 1945.jpg" },
  { slug: "princess-iron-fan", titel: "Princess Iron Fan", poster: "Princess Iron Fan Poster.webp" },
  { slug: "gertie", titel: "Gertie the Dinosaur", poster: "Gertie the Dinosaur poster.jpg" },
  // NASA-Bildmaterial (US-Regierung, gemeinfrei)
  { slug: "apollo", titel: "Apollo – Die Mondmissionen", poster: "Aldrin Apollo 11 original.jpg" },
  { slug: "hubble", titel: "Hubble – Blick ins All", poster: "Hubble ultra deep field.jpg" },
  { slug: "curiosity", titel: "Curiosity – Roboter auf dem Mars", poster: "PIA16239 High-Resolution Self-Portrait by Curiosity Rover Arm Camera.jpg" },
  { slug: "space-shuttle", titel: "Space Shuttle – Die Raumfähren", poster: "STS120LaunchHiRes-edit1.jpg" },
  { slug: "blue-marble", titel: "Blue Marble – Die Erde von oben", poster: "The Earth seen from Apollo 17.jpg" },
  { slug: "voyager", titel: "Voyager – Die große Reise", poster: "Pale Blue Dot.png" },
];

const POSTER = [300, 450], ART = [1280, 720], KLEIN = [200, 300];
const ERLAUBT = /^(public domain|cc0|cc[ -]by(-sa)? \d\.\d)$/i;
const UA = { "User-Agent": "foyer-fixtures/1.0 (Testdaten-Bilder; https://github.com/nichtlegacy/foyer)" };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const nurLizenzen = process.argv.includes("--lizenzen");

async function api(params) {
  const u = new URL("https://commons.wikimedia.org/w/api.php");
  u.search = new URLSearchParams({ format: "json", action: "query", ...params });
  for (let i = 1; i <= 6; i++) {
    const t = await (await fetch(u, { headers: UA })).text();
    try { return JSON.parse(t); } catch { await warte(4000 * i); }
  }
  throw new Error("Commons-API antwortet nicht");
}

// Commons-Metadaten der Dateien (Lizenz, Urheber, Vorschau-URL in der gewünschten Breite)
async function info(dateien, breite) {
  const aus = new Map();
  for (let i = 0; i < dateien.length; i += 25) {
    const j = await api({
      prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: String(breite), redirects: "1",
      iiextmetadatafilter: "LicenseShortName|Artist|NonFree", titles: dateien.slice(i, i + 25).map((d) => `File:${d}`).join("|"),
    });
    const ziel = new Map(); // normalisierter Titel → Anfragename (Commons normalisiert Titel und löst Weiterleitungen auf)
    for (const n of [...(j.query?.normalized ?? []), ...(j.query?.redirects ?? [])]) ziel.set(n.to, ziel.get(n.from) ?? n.from);
    for (const p of Object.values(j.query?.pages ?? {})) {
      const f = p.imageinfo?.[0];
      if (!f) throw new Error(`Commons kennt die Datei nicht: ${p.title}`);
      const m = f.extmetadata ?? {};
      const text = (k) => (m[k]?.value ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const name = (ziel.get(p.title) ?? p.title).replace(/^File:/, "");
      aus.set(name, { datei: p.title.replace(/^File:/, ""), lizenz: text("LicenseShortName"), urheber: text("Artist"), nonfree: text("NonFree"), url: f.thumburl ?? f.url, breite: f.width, hoehe: f.height });
    }
    await warte(1200);
  }
  return aus;
}

function pruefe(i, name) {
  if (!ERLAUBT.test(i.lizenz) || /^true$/i.test(i.nonfree)) throw new Error(`Lizenz nicht eindeutig frei: ${name} → „${i.lizenz}“`);
}

async function lade(url, ziel) {
  if (existsSync(ziel)) return readFileSync(ziel);
  for (let i = 1; i <= 6; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); mkdirSync(dirname(ziel), { recursive: true }); writeFileSync(ziel, b); return b; }
    await warte(3000 * i);
  }
  throw new Error(`Download fehlgeschlagen: ${url}`);
}

const lese = (n) => JSON.parse(readFileSync(`src/server/fixtures/${n}.json`, "utf8"));
const daten = lese("daten"), statistik = lese("statistik");
const werkNachTitel = new Map(WERKE.map((w) => [w.titel, w]));
const werk = (titel) => werkNachTitel.get(titel) ?? (() => { throw new Error(`Kein Werk für den Titel „${titel}“ in WERKE`); })();

const plakate = WERKE.map((w) => w.poster), hintergruende = WERKE.filter((w) => w.art).map((w) => w.art);
const posterInfo = await info(plakate, 640);
const artInfo = await info(hintergruende, 1600);
for (const [n, i] of [...posterInfo, ...artInfo]) pruefe(i, n);

if (nurLizenzen) {
  for (const w of WERKE) for (const [art, name, m] of [["Poster", w.poster, posterInfo], w.art && ["Hintergrund", w.art, artInfo]].filter(Boolean)) {
    const i = m.get(name);
    console.log(`${w.titel}\t${art}\thttps://commons.wikimedia.org/wiki/File:${encodeURIComponent(i.datei.replaceAll(" ", "_"))}\t${i.lizenz}\t${i.urheber}`);
  }
  process.exit(0);
}

const cache = join(tmpdir(), "foyer-fixtures-bilder");
const ausCommons = async (name, m, breite) => lade(m.get(name).url, join(cache, `${breite}-${createHash("sha256").update(name).digest("hex").slice(0, 16)}`));
const schreibe = (pfad, sh, q) => { const z = join("public", pfad); mkdirSync(dirname(z), { recursive: true }); return sh.webp({ quality: q }).toFile(z); };
const zuschnitt = ([b, h], fokus = "attention") => ({ width: b, height: h, fit: "cover", position: sharp.strategy[fokus] ?? fokus });

rmSync("public/fixtures", { recursive: true, force: true });

// 1. Poster und Hintergründe, dazu die Poster als Puffer für die Mosaike
const puffer = new Map();
for (const w of WERKE) {
  const quelle = await ausCommons(w.poster, posterInfo, 640);
  await schreibe(`/fixtures/p/${w.slug}.webp`, sharp(quelle).resize(zuschnitt(POSTER, w.fokus)), 74);
  puffer.set(w.titel, await sharp(quelle).resize(zuschnitt([100, 150])).toBuffer());
  if (w.art) await schreibe(`/fixtures/a/${w.slug}.webp`, sharp(await ausCommons(w.art, artInfo, 1600)).resize(zuschnitt(ART)), 70);
}

// 2. Sammlungs-Poster: Mosaik aus vier Postern der jeweiligen Bibliothek, je Sammlung um eins versetzt
for (const [lib, liste] of Object.entries(daten.sammlungenRoh)) {
  const titel = daten.regale[lib].map((t) => t.titel);
  for (const [i, s] of liste.entries()) {
    const vier = [0, 1, 2, 3].map((k) => puffer.get(titel[(i + k) % titel.length]));
    await schreibe(`/fixtures/sammlungen/${s.ratingKey}.webp`, sharp({ create: { width: 200, height: 300, channels: 3, background: "#141414" } })
      .composite(vier.map((input, k) => ({ input, left: (k % 2) * 100, top: Math.floor(k / 2) * 150 }))), 72);
  }
}

// 3. Statistik-Ranglisten: Poster nach Titel
for (const t of Object.values(statistik.tops)) for (const z of [...t.serien, ...t.filme])
  await schreibe(`/fixtures/statistik/${z.ratingKey}.webp`, sharp(await ausCommons(werk(z.titel).poster, posterInfo, 640)).resize(zuschnitt(KLEIN)), 72);

// 4. Neutrale Verläufe (ausgeblendete Bibliotheken) und Avatar
const farbe = (name, l) => `hsl(${createHash("sha256").update(name).digest().readUInt16BE(0) % 360} 22% ${l}%)`;
const verlauf = (pfad, [b, h]) => `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${farbe(pfad, 30)}"/><stop offset="1" stop-color="${farbe(pfad + "x", 14)}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect x="1" y="1" width="${b - 2}" height="${h - 2}" fill="none" stroke="#fff" stroke-opacity=".08"/></svg>`;
const neutral = new Set();
const suche = (o) => (typeof o === "string" ? /^\/fixtures\/regal-.+\.webp$/.test(o) && neutral.add(o) : o && typeof o === "object" && Object.values(o).forEach(suche));
suche(daten);
for (const p of neutral) await schreibe(p, sharp(Buffer.from(verlauf(p, KLEIN))), 40);
await schreibe("/fixtures/avatar.webp", sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="100%" height="100%" fill="#313131"/><circle cx="48" cy="38" r="16" fill="#999"/><path d="M16 96a32 28 0 0 1 64 0z" fill="#999"/></svg>`)), 40);

// 5. Jeder Bildverweis der Testdaten muss jetzt existieren
const fehlt = [];
const pruefeVerweise = (o) => (typeof o === "string" ? /^\/fixtures\/.+\.webp$/.test(o) && !existsSync(join("public", o)) && fehlt.push(o) : o && typeof o === "object" && Object.values(o).forEach(pruefeVerweise));
pruefeVerweise(daten);
if (fehlt.length) throw new Error(`Bildverweise ohne Datei: ${fehlt.join(", ")}`);
console.log(`${WERKE.length} Werke, ${hintergruende.length} Hintergründe, ${neutral.size} neutrale Verläufe in public/fixtures`);
