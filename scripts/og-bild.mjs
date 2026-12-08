// Neutrales Vorschaubild für geteilte Links (kein Servername) neu erzeugen: Dev-Server mit Testdaten auf 3310 starten (`FOYER_DATA=fixtures npm run dev`), dann `node scripts/og-bild.mjs`.
import { chromium } from '@playwright/test';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await ctx.addCookies([{ name: 'foyer-mode', value: 'dark', url: 'http://127.0.0.1:3310' }]);
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:3310/geraete', { waitUntil: 'networkidle' });
await p.evaluate(() => {
  const plate = (slug) => document.querySelector(`a.g[href="/geraete/${slug}"] .plate`)?.outerHTML ?? '';
  const reihen = [['samsung', 'apple-tv', 'lg'], ['playstation', 'android-tv', 'iphone-ipad'], ['rechner', 'infuse', 'plezy']];
  const kacheln = reihen.map((r, i) => `<div class="og-reihe" style="margin-left:${i * -36}px">${r.map((s) => `<div class="og-k">${plate(s)}</div>`).join('')}</div>`).join('');
  document.body.innerHTML = `
  <style>
    html,body{margin:0;background:#121212}
    .og{position:relative;width:1200px;height:630px;overflow:hidden;background:#121212;font-family:var(--ui);color:#f2f2f2}
    .og-text{position:absolute;left:72px;top:72px;width:560px;z-index:2}
    .og-brand{display:flex;align-items:center;gap:14px;font-size:28px;font-weight:600}
    .og-brand span{font-weight:400;color:#999}
    .og-brand .og-mark{width:48px;height:48px;border-radius:12px;background:#1b1b1b;box-shadow:inset 0 0 0 1px rgb(255 255 255 / .08);color:#e5a00d;display:grid;place-items:center}
    .og-mark svg{width:34px;height:34px}
    .og h1{margin:120px 0 0;font-size:68px;line-height:1.04;font-weight:700;letter-spacing:-.025em;text-wrap:balance}
    .og p{margin:24px 0 0;font-size:28px;line-height:1.35;color:#a3a3a3;max-width:520px}
    .og-kacheln{position:absolute;left:712px;top:-20px;display:grid;gap:20px;transform:rotate(-8deg);transform-origin:top left}
    .og-reihe{display:flex;gap:20px}
    .og-k{width:220px;padding:10px;border-radius:22px;background:#1b1b1b}
    .og-k .plate{height:132px;border-radius:14px}
    .og-fade{position:absolute;inset:0;background:linear-gradient(90deg,#121212 54%,rgb(18 18 18 / 0) 61%);z-index:1}
  </style>
  <div class="og">
    <div class="og-kacheln">${kacheln}</div>
    <div class="og-fade"></div>
    <div class="og-text">
      <div class="og-brand"><span class="og-mark"><svg viewBox="11 11 42 42"><path d="M32 19c-5-4-12-5-19-4v31c7-1 14 0 19 4 5-4 12-5 19-4V15c-7-1-14 0-19 4z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M32 19v31" stroke="currentColor" stroke-width="4"/><path d="M38 27v12l9-6z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></span>Foyer</div>
      <h1>Plex einrichten</h1>
      <p>Anleitungen für jedes Gerät, Bibliotheken und Hilfe</p>
    </div>
  </div>`;
});
await p.waitForTimeout(300);
await p.locator('.og').screenshot({ path: 'src/app/opengraph-image.png' });
await b.close();
