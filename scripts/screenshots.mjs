// Screenshots für README und Landingpage (docs/screenshots/) neu erzeugen, jede Seite als Desktop und Mobil:
// Dev-Server mit Testdaten auf 3310 starten (`FOYER_DATA=fixtures npm run dev`), dann `node scripts/screenshots.mjs`.
import { chromium } from "@playwright/test";
import sharp from "sharp";

const BASIS = "http://127.0.0.1:3310";
const SEITEN = { start: "/", geraete: "/geraete", bibliothek: "/bibliothek", hilfe: "/hilfe", statistik: "/statistik", onboarding: "/willkommen" };
const GROESSEN = { "": { width: 1440, height: 900 }, "-mobil": { width: 390, height: 844 } };

const b = await chromium.launch();
for (const [endung, viewport] of Object.entries(GROESSEN)) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await ctx.addCookies([{ name: "foyer-mode", value: "dark", url: BASIS }]);
  const p = await ctx.newPage();
  for (const [name, pfad] of Object.entries(SEITEN)) {
    await p.goto(BASIS + pfad, { waitUntil: "networkidle" });
    // Den Hinweis des Dev-Servers ausblenden, er gehört nicht zur Oberfläche
    await p.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(500);
    const datei = `docs/screenshots/${name}${endung}.webp`;
    await sharp(await p.screenshot()).webp({ quality: 82 }).toFile(datei);
    console.log(datei);
  }
  await ctx.close();
}
await b.close();
