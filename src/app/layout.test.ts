import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi, it, expect } from "vitest";
import { useInstanz } from "@/components/instanz-kontext";

vi.mock("next/font/google", () => ({ Figtree: () => ({ variable: "" }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-foyer-pfad": "/login" }) }));
vi.mock("@/server/session", () => ({ getSession: async () => null }));
vi.mock("@/server/admin-zugriff", () => ({ istAdmin: async () => false }));
vi.mock("@/server/bibliotheken", () => ({ zugang: async () => ({}) }));
vi.mock("@/server/dienste", () => ({ dienste: () => ({ seerr: true, kuma: true }) }));
vi.mock("@/server/instanz", () => ({ instanz: () => ({ name: "Demo", plexWebUrl: "https://plex-web.test" }) }));
vi.mock("@/server/links", () => ({ seerrLink: () => "https://seerr.test", statusLink: () => "https://kuma.test" }));
vi.mock("@/lib/hilfe", () => ({ hilfeIndex: vi.fn() }));

it("die ausgeloggte Seitenhülle gibt dem InstanzProvider nur den Namen", async () => {
  const { default: Layout } = await import("./layout");
  const InstanzWert = () => createElement("pre", null, JSON.stringify(useInstanz()));
  const html = renderToStaticMarkup(await Layout({ children: createElement(InstanzWert) }));
  expect(html).toContain("<pre>{&quot;name&quot;:&quot;Demo&quot;}</pre>");
  expect(html).not.toMatch(/plex-web\.test|seerr\.test|kuma\.test/);
});
