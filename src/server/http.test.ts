import { expect, it, vi } from "vitest";
import { begrenzt, readCapped } from "./http";

it("gibt den Body nach vollständigem Lesen frei", async () => {
  const res = new Response("abc");
  expect(await readCapped(res, 3)).toEqual(new Uint8Array([97, 98, 99]));
  expect(res.body?.locked).toBe(false);
});

it("bricht einen zu großen Stream ab und gibt den Reader frei", async () => {
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(4)); },
    cancel,
  });
  expect(await readCapped(new Response(body), 3)).toBeNull();
  expect(cancel).toHaveBeenCalledOnce();
  expect(body.locked).toBe(false);
});

it("gibt den Reader auch nach einem Lesefehler frei", async () => {
  const fehler = new DOMException("Testabbruch", "TimeoutError");
  const body = new ReadableStream({
    pull(controller) { controller.error(fehler); },
  });
  await expect(readCapped(new Response(body), 3)).rejects.toBe(fehler);
  expect(body.locked).toBe(false);
});

it("begrenzt die Gleichzeitigkeit und behält die Reihenfolge", async () => {
  const platz = begrenzt(2);
  let aktiv = 0;
  let max = 0;
  const reihenfolge: number[] = [];
  const aufgabe = (i: number) => platz(async () => {
    reihenfolge.push(i);
    max = Math.max(max, ++aktiv);
    await new Promise((r) => setTimeout(r, 5));
    aktiv--;
    if (i === 1) throw new Error("fehlgeschlagen");
    return i;
  });
  const ergebnis = await Promise.allSettled([0, 1, 2, 3, 4].map(aufgabe));
  expect(max).toBe(2);
  expect(reihenfolge).toEqual([0, 1, 2, 3, 4]);
  expect(ergebnis.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled", "fulfilled", "fulfilled"]);
});
