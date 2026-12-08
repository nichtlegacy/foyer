import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SpracheProvider } from "@/components/sprache-kontext";
import type { AbschnittStand } from "@/lib/einstellungen";

/**
 * Die Sperre der Bibliothekskarte: Antwortet Plex nicht, sind Felder und Speichern gesperrt, „Zurücksetzen“ bleibt (der Ausweg aus einer
 * ungültigen gespeicherten Liste). Ist die Oberfläche insgesamt nur lesend, gibt es keinen der beiden Knöpfe.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./actions", () => ({ speichere: async () => ({ ok: false, grund: "fehler" }), setzeZurueck: async () => ({ ok: false, grund: "fehler" }) }));
const { KarteBibliotheken } = await import("./karte-bibliotheken");

const PLEX = [{ id: 1, name: "Filme", typ: "movie" as const, anzahl: 10 }];
const stand = (o: Partial<AbschnittStand<"bibliotheken">> = {}): AbschnittStand<"bibliotheken"> => ({ wirksam: [], yaml: [], quelle: "oberflaeche", rev: 3, ungueltig: true, ...o });
const html = (plexOk: boolean, gesperrt = false, s = stand()) =>
  // Ohne JSX (.test.ts): `children` ist im Typ des Providers Pflicht und steht deshalb in den Props
  // eslint-disable-next-line react/no-children-prop
  renderToStaticMarkup(createElement(SpracheProvider, { locale: "de", zeitzone: "Europe/Berlin", children: createElement(KarteBibliotheken, { stand: s, gesperrt, plex: PLEX, plexOk }) }));
/** Der Knopf der Leiste mit dieser Beschriftung (die tragen `aria-disabled`, der gleichnamige im Dialog nicht): vorhanden und bedienbar? */
const knopf = (h: string, text: string) => {
  const m = h.match(new RegExp(`<button[^>]*aria-disabled="(true|false)"[^>]*>${text}</button>`));
  return m ? (m[1] === "true" ? "aus" : "an") : "fehlt";
};
const gesperrteFelder = (h: string) => (h.match(/ disabled=""/g) ?? []).length;

describe("Bibliothekskarte: Sperren", () => {
  it("Plex antwortet: bei ungültiger gespeicherter Liste lässt sich zurücksetzen, Felder sind bedienbar", () => {
    const h = html(true);
    expect(knopf(h, "Zurücksetzen")).toBe("an");
    expect(h).not.toContain("Plex hat nicht geantwortet");
  });
  it("Plex antwortet nicht: Felder gesperrt und Speichern aus, aber Zurücksetzen bleibt bedienbar", () => {
    const h = html(false);
    expect(h).toContain("Plex hat nicht geantwortet");
    expect(knopf(h, "Speichern")).toBe("aus");
    expect(knopf(h, "Zurücksetzen")).toBe("an");
    expect(gesperrteFelder(h)).toBeGreaterThan(gesperrteFelder(html(true)));
  });
  it("Plex antwortet nicht und nichts ist gespeichert: nichts zum Zurücksetzen", () => {
    expect(knopf(html(false, false, stand({ quelle: "yaml", rev: 0, ungueltig: false })), "Zurücksetzen")).toBe("aus");
  });
  it("Oberfläche nur lesend (FOYER_SETTINGS_UI=false, falsche Adresse): keine Knöpfe", () => {
    const h = html(true, true);
    expect(knopf(h, "Speichern")).toBe("fehlt");
    expect(knopf(h, "Zurücksetzen")).toBe("fehlt");
    expect(h).toContain("Nur lesen");
  });
});
