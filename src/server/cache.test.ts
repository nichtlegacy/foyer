import { describe, expect, it, vi } from "vitest";
import { Cache, RETRY_MS } from "./cache";
import { QuelleFehler } from "./http";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("Cache", () => {
  it("holt einmal und liefert danach aus dem Speicher", async () => {
    const c = new Cache();
    const f = vi.fn(async () => 1);
    let t = 0;
    const now = () => t;
    expect(await c.hole("a", 1000, f, { now })).toMatchObject({ ok: true, data: 1 });
    t = 500;
    await c.hole("a", 1000, f, { now });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("gleichzeitige Anfragen teilen sich einen Abruf", async () => {
    const c = new Cache();
    const f = vi.fn(async () => {
      await tick();
      return "x";
    });
    const r = await Promise.all([c.hole("a", 1000, f), c.hole("a", 1000, f), c.hole("a", 1000, f)]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(r.every((x) => x.ok && x.data === "x")).toBe(true);
  });

  it("liefert abgelaufene Daten sofort und erneuert im Hintergrund", async () => {
    const c = new Cache();
    let t = 0;
    const now = () => t;
    let n = 0;
    const f = async () => {
      await tick();
      return ++n;
    };
    await c.hole("a", 1000, f, { now });
    t = 2000;
    const alt = await c.hole("a", 1000, f, { now });
    expect(alt).toMatchObject({ ok: true, data: 1 });
    await tick();
    await tick();
    expect(await c.hole("a", 1000, f, { now })).toMatchObject({ ok: true, data: 2 });
  });

  it("behält bei Fehler den letzten guten Stand, mit Fehlermeldung", async () => {
    const c = new Cache();
    let t = 0;
    const now = () => t;
    await c.hole("a", 1000, async () => "gut", { now });
    t = 2000;
    await c.hole("a", 1000, async () => Promise.reject(new QuelleFehler("Plex nicht erreichbar")), { now });
    await tick();
    const r = await c.hole("a", 1000, async () => "egal", { now });
    expect(r).toMatchObject({ ok: false, fehler: "Plex nicht erreichbar", data: "gut" });
    expect(r.stand).toBeDefined();
  });

  it("streng: abgelaufen wartet auf die Erneuerung, scheitert sie, kommt kein alter Stand (fail closed)", async () => {
    const c = new Cache();
    let t = 0;
    const now = () => t;
    await c.hole("a", 1000, async () => "alt", { now, streng: true });
    t = 2000;
    expect(await c.hole("a", 1000, async () => "neu", { now, streng: true })).toMatchObject({ ok: true, data: "neu" });
    t = 4000;
    const r = await c.hole("a", 1000, async () => Promise.reject(new QuelleFehler("Plex nicht erreichbar")), { now, streng: true });
    expect(r).toEqual({ ok: false, fehler: "Plex nicht erreichbar" });
    // auch während der Retry-Sperre nichts Altes
    expect(await c.hole("a", 1000, async () => "egal", { now, streng: true })).toMatchObject({ ok: false });
  });

  it("ohne Stand kommt ein Fehler ohne Daten, nie eine Ausnahme, und Retry wartet", async () => {
    const c = new Cache();
    let t = 0;
    const now = () => t;
    const f = vi.fn(async (): Promise<number> => {
      throw new Error("geheim: https://x/?token=abc");
    });
    const r = await c.hole("a", 1000, f, { now });
    expect(r).toEqual({ ok: false, fehler: "Abruf fehlgeschlagen" });
    await c.hole("a", 1000, f, { now });
    expect(f).toHaveBeenCalledTimes(1);
    t = RETRY_MS + 1;
    await c.hole("a", 1000, f, { now });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("bricht Abrufe nach dem Zeitlimit ab", async () => {
    const c = new Cache();
    const r = await c.hole("a", 1000, () => new Promise<number>(() => {}), { timeoutMs: 20 });
    expect(r).toMatchObject({ ok: false, fehler: "Quelle antwortet nicht rechtzeitig" });
  });

  it("begrenzt die Zahl der Einträge", async () => {
    const c = new Cache(3);
    for (let i = 0; i < 10; i++) await c.hole(`k${i}`, 1000, async () => i);
    expect(c.size).toBeLessThanOrEqual(3);
  });

  it("verdrängt den am längsten ungenutzten Eintrag, nicht den ältesten", async () => {
    const c = new Cache(3);
    const f = vi.fn(async () => 1);
    for (const k of ["a", "b", "c"]) await c.hole(k, 60_000, f);
    await c.hole("a", 60_000, f); // „a“ ist der älteste, aber gerade benutzt
    await c.hole("d", 60_000, f); // verdrängt „b“
    expect(f).toHaveBeenCalledTimes(4);
    await c.hole("a", 60_000, f);
    await c.hole("c", 60_000, f);
    expect(f).toHaveBeenCalledTimes(4); // a und c sind noch da
    await c.hole("b", 60_000, f);
    expect(f).toHaveBeenCalledTimes(5); // b musste neu geholt werden
  });
});

describe("Cache.setze", () => {
  it("ersetzt den Stand und hebt eine Fehlersperre auf", async () => {
    const c = new Cache();
    await c.hole("k", 1000, async () => {
      throw new Error("x");
    });
    c.setze("k", 5, Date.now());
    const r = await c.hole("k", 60_000, async () => 9);
    expect(r).toMatchObject({ ok: true, data: 5 });
  });
  it("ersetzt einen jüngeren Stand nicht durch einen älteren (ein früherer Abruf kommt später an)", async () => {
    const c = new Cache();
    const lies = async () => (await c.hole("k", 60_000, async () => "abruf", { now: () => 2500 })).data;
    c.setze("k", "neu", 2000);
    c.setze("k", "alt", 1000);
    expect(await lies()).toBe("neu");
    c.setze("k", "neuer", 2400);
    expect(await lies()).toBe("neuer");
  });
});
