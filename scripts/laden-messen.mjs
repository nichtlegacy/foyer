// Messung der Ladeeindrücke (docs: DESIGN.md → Building blocks (Loading placeholders)). Vom Projektordner aus, gegen einen Produktions-Build mit Live-Daten:
//   FOYER_COOKIE_FILE=/tmp/cookie node scripts/laden-messen.mjs <label> [/,/bibliothek,...]
// Umgebung: BASE (Standard http://127.0.0.1:3450), BREITEN (1440,390), ONLYKALT=1, TALL=1, DROSSEL=1, OUT (Standard /tmp/foyer-laden).
// Ergebnis: <OUT>/<label>.json (LCP, CLS mit Verursachern, Zeit bis kein Platzhalter mehr da ist, Höhen von Platzhalter und Echtem) + Bildschirmfotos.
// Sprünge je Platzhalter: laden-landmarken.mjs. Das Cookie ist ein signiertes foyer_session (erzeugeSession aus src/server/sitzung.ts); nie ausgeben.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const label = process.argv[2] ?? "vorher";
const BASE = process.env.BASE ?? "http://127.0.0.1:3450";
const cookie = readFileSync(process.env.FOYER_COOKIE_FILE, "utf8").trim();
const seiten = (process.argv[3] ?? "/,/bibliothek,/sammlungen,/statistik,/admin,/geraete,/geraete/android-tv,/hilfe,/hilfe/4k-hdr").split(",");
const breiten = (process.env.BREITEN ?? "1440,390").split(",").map((w) => ({ n: +w, w: +w, h: +w < 500 ? 844 : 900 }));
const drossel = process.env.DROSSEL === "1";
const OUT = process.env.OUT ?? "/tmp/foyer-laden";
mkdirSync(`${OUT}/${label}`, { recursive: true });

const init = () => {
  window.__m = { cls: 0, shifts: [], lcp: null, lcpEl: null, fcp: null, frei: null, hoehen: [] };
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__m.cls += e.value;
      window.__m.shifts.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), n: (e.sources ?? []).slice(0, 3).map((s) => (s.node?.className?.toString?.() || s.node?.nodeName || "?").slice(0, 40) + ":" + Math.round(s.previousRect.y) + "→" + Math.round(s.currentRect.y) + "/h" + Math.round(s.previousRect.height) + "→" + Math.round(s.currentRect.height)) });
    }
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => {
    const e = l.getEntries().at(-1);
    window.__m.lcp = Math.round(e.startTime);
    window.__m.lcpEl = (e.element?.tagName ?? "?") + "." + (e.element?.className?.toString?.().slice(0, 30) ?? "") + " " + (e.url ? e.url.replace(/^https?:\/\/[^/]+/, "").slice(0, 50) : "");
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__m.fcp = Math.round(e.startTime);
  }).observe({ type: "paint", buffered: true });
  // Zeit, bis kein Platzhalter mehr da ist; Seitenhöhe im Verlauf
  let letzte = 0, maxBusy = 0;
  const snap = () => {
    const root = document.querySelector("main");
    const o = {}; const seen = {};
    const lab = (c) => { const base = (c.tagName.toLowerCase() + "." + (c.className?.toString?.().split(" ").filter((x) => !/^[a-zA-Z0-9]{3,8}_/.test(x)).join(".") || "") + "|" + ((c.querySelector?.("h1,h2")?.textContent) || c.getAttribute?.("aria-label") || "")).slice(0, 48); seen[base] = (seen[base] ?? 0) + 1; return seen[base] > 1 ? base + "#" + seen[base] : base; };
    const lvl = (el, p) => { for (const c of el.children) { if (c.tagName === "SCRIPT" || c.tagName === "TEMPLATE" || c.tagName === "STYLE") continue; const r = c.getBoundingClientRect(); o[p + lab(c)] = Math.round(r.height); } };
    if (root) { for (const w of root.children) { lvl(w, ""); for (const sec of w.children) if (sec.classList?.contains("sec")) lvl(sec, "  "); } }
    return o;
  };
  window.__snap = snap;
  const tick = () => {
    const nb = document.querySelectorAll('[aria-busy="true"]').length;
    if (nb > maxBusy && document.body) { maxBusy = nb; window.__m.skel = snap(); window.__m.skelT = Math.round(performance.now()); }
    if (nb > 0) window.__m.letzterSkel = snap();
    const t = performance.now();
    const h = document.documentElement.scrollHeight;
    if (h !== letzte) { window.__m.hoehen.push([Math.round(t), h]); letzte = h; }
    if (document.body && window.__m.frei == null && t > 50 && !document.querySelector('[aria-busy="true"]') && document.readyState !== "loading") { window.__m.frei = Math.round(t); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const browser = await chromium.launch();
const out = {};
for (const b of breiten) {
  for (const s of seiten) {
    let ctx = null, p = null;
    for (const lauf of (process.env.ONLYKALT ? ["kalt"] : ["kalt", "warm"])) {
      if (lauf === "kalt") ctx = await browser.newContext({ viewport: { width: b.w, height: process.env.TALL ? 9000 : b.h }, deviceScaleFactor: 1, isMobile: b.w < 500, hasTouch: b.w < 500 });
      if (lauf === "kalt") { await ctx.addCookies([{ name: "foyer_session", value: cookie, url: BASE }]);
      await ctx.addInitScript(init);
      p = await ctx.newPage(); }
      if (drossel && lauf === "kalt") {
        const c = await ctx.newCDPSession(p);
        await c.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: 750 * 1024 / 8 });
        await c.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      }
      let status = 0;
      try {
        const r = await p.goto(BASE + s, { waitUntil: "load", timeout: 60000 });
        status = r?.status() ?? 0;
        await p.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
        await p.waitForTimeout(1500);
      } catch (e) { out[`${b.n} ${s} ${lauf}`] = { fehler: String(e).slice(0, 100) }; continue; }
      const m = await p.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0];
        const res = performance.getEntriesByType("resource");
        const js = res.filter((r) => r.initiatorType === "script" || /\.js/.test(r.name));
        const fehlerBilder = [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc.replace(/^https?:\/\/[^/]+/, "").slice(0, 60));
        const ohneMasse = [...document.images].filter((i) => !(i.getAttribute("width") && i.getAttribute("height")) && !getComputedStyle(i).aspectRatio.match(/\d/) ).length;
        return { ...window.__m, ttfb: Math.round(nav.responseStart), dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), jsKB: Math.round(js.reduce((a, r) => a + (r.transferSize || r.encodedBodySize || 0), 0) / 1024), nJs: js.length, fehlerBilder, ohneMasse, nImgs: document.images.length, hoeheEnde: document.documentElement.scrollHeight, final: window.__snap(), breiteScroll: document.documentElement.scrollWidth > innerWidth };
      });
      m.cls = +m.cls.toFixed(4);
      m.status = status;
      m.hoehen = m.hoehen.length > 6 ? [...m.hoehen.slice(0, 3), ...m.hoehen.slice(-3)] : m.hoehen;
      out[`${b.n} ${s} ${lauf}`] = m;
      if (lauf === "kalt") await p.screenshot({ path: `${OUT}/${label}/${b.n}${s.replace(/\//g, "_")}.png`, fullPage: true });
    }
    await ctx.close();
  }
}
await browser.close();
writeFileSync(`${OUT}/${label}.json`, JSON.stringify(out, null, 1));
console.log("fertig");
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(34), v.fehler ?? `st${v.status} LCP ${v.lcp} FCP ${v.fcp} CLS ${v.cls} frei ${v.frei} js ${v.jsKB}KB/${v.nJs} bild:${v.nImgs} ohneMasse:${v.ohneMasse} kaputt:${v.fehlerBilder.length} h ${v.hoeheEnde}${v.breiteScroll ? " HSCROLL" : ""}`);
