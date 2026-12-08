import { expect, test } from "vitest";
import { GET } from "./route";

test("Health: 200, nur status, nicht cachebar", async () => {
  const res = GET();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ status: "ok" });
});
