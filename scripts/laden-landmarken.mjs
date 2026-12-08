// Sprünge beim Laden (DESIGN.md → Building blocks (Loading placeholders)): y-Lage jeder Überschrift und der Fußzeile im Platzhalter-Zustand und danach, dazu die Höhe
// jedes Platzhalters. „Sprung hier“ ist die Verschiebung, die an dieser Stelle neu dazukommt; 0 heißt: der Platzhalter davor hatte die richtige Höhe.
//   BASE=http://127.0.0.1:3322 node scripts/laden-landmarken.mjs <label> <pfad> [breite] [Cookie foyer-live]
// Dev-Server mit Testdaten (FOYER_DATA=fixtures); damit die Platzhalter lange genug stehen, in src/server/daten.ts, verwaltung.ts und
// verwaltung-server.ts vorübergehend am Anfang jeder exportierten async-Funktion `await new Promise((r) => setTimeout(r, 2500));` einfügen (nie committen).
// Ergebnis: Text auf der Konsole, Bildschirmfotos <OUT>/<label>/<breite><pfad>-laden.png und -fertig.png (OUT, Standard /tmp/foyer-laden).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const [label, pfad, breite = "1440", live] = process.argv.slice(2);
const BASE = process.env.BASE ?? "http://127.0.0.1:3322";
const W = +breite, H = W < 500 ? 844 : 900;
const OUT = process.env.OUT ?? "/tmp/foyer-laden";
mkdirSync(`${OUT}/${label}`, { recursive: true });
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: H }, isMobile: W < 500, hasTouch: W < 500 });
if (live !== undefined) await ctx.addCookies([{ name: "foyer-live", value: live, url: BASE }]);
const p = await ctx.newPage();
const lm = () => [...document.querySelectorAll("main h1, main h2, footer, main [aria-busy=true]")].map((e) => {
  const r = e.getBoundingClientRect();
  return { k: e.matches("[aria-busy=true]") ? "SK:" + (e.getAttribute("aria-label") ?? e.className) : e.tagName === "FOOTER" ? "footer" : e.textContent.trim().slice(0, 40), y: Math.round(r.top + scrollY), h: Math.round(r.height) };
}).concat([{ k: "DOC", y: document.documentElement.scrollHeight, h: 0 }]);
const slug = pfad.replace(/[^a-z0-9]+/gi, "_");
await p.goto(BASE + pfad, { waitUntil: "commit" });
await p.waitForSelector("[aria-busy=true]", { timeout: 15000 }).catch(() => {});
await p.waitForTimeout(700);
const sk = await p.evaluate(lm);
const nsk = await p.evaluate(() => document.querySelectorAll("[aria-busy=true]").length);
await p.screenshot({ path: `${OUT}/${label}/${W}${slug}-laden.png`, fullPage: true });
await p.waitForFunction(() => !document.querySelector("[aria-busy=true]"), null, { timeout: 40000 }).catch(() => console.log("busy bleibt"));
await p.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
await p.waitForTimeout(800);
const fin = await p.evaluate(lm);
await p.screenshot({ path: `${OUT}/${label}/${W}${slug}-fertig.png`, fullPage: true });
console.log(`--- ${pfad} @${W} (Platzhalter beim Messen: ${nsk})`);
const used = new Set();
let prev = 0;
for (const a of sk.filter((x) => !x.k.startsWith("SK:") || true)) {
  if (a.k.startsWith("SK:")) { console.log(`  [skel] y${a.y} h${a.h} ${a.k}`); continue; }
  const bi = fin.findIndex((f, i) => !used.has(i) && f.k === a.k);
  if (bi < 0) { console.log(`  ${a.k}: nur im Platzhalterzustand`); continue; }
  used.add(bi); const f = fin[bi];
  const d = f.y - a.y;
  console.log(`  ${a.k.padEnd(42)} skel y${String(a.y).padStart(5)}  fertig y${String(f.y).padStart(5)}  Δ${String(d).padStart(5)}  (Sprung hier ${d - prev})`);
  prev = d;
}
for (const f of fin.filter((_, i) => !used.has(i))) console.log(`  nur fertig: ${f.k} y${f.y} h${f.h}`);
await b.close();
