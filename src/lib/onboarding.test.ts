import { describe, expect, it } from "vitest";
import { ablauf, ansichtVon, anleitungSlug, ersterNachWahl, geraeteListe, istAnleitung, istSchritt, sichererPfad, stufe } from "./onboarding";

describe("istSchritt", () => {
  it("nimmt bekannte Schritte", () => {
    for (const s of ["willkommen", "geraete", "fertig", "geraet:apple-tv:3", "privatsphaere:1"]) expect(istSchritt(s)).toBe(true);
  });
  it("verwirft Unbekanntes", () => {
    for (const s of ["", "x", "geraet:nope:1", "geraet:apple-tv:0", "geraet:apple-tv:abc", "geraet:privatsphaere:1", "privatsphaere:0", "../x", 5, null]) expect(istSchritt(s)).toBe(false);
  });
});

describe("geraeteListe", () => {
  it("filtert, entdoppelt und ordnet nach GERAETE", () => {
    expect(geraeteListe(["lg", "evil", "samsung", "lg", "privatsphaere"])).toEqual(["samsung", "lg"]);
    expect(geraeteListe("lg")).toEqual([]);
  });
});

describe("ablauf", () => {
  it("macht aus jedem Gerät eine Ansicht, Privatsphäre einmal danach", () => {
    const a = ablauf(["lg", "apple-tv", "evil"]);
    expect(a).toEqual(["willkommen", "geraete", "geraet:lg", "geraet:apple-tv", "privatsphaere", "bibliotheken", "sammlungen", "wuensche", "guide", "fertig"]);
  });
  it("ohne Auswahl keine Geräteansichten", () => {
    expect(ablauf([])).toEqual(["willkommen", "geraete", "privatsphaere", "bibliotheken", "sammlungen", "wuensche", "guide", "fertig"]);
  });
});

describe("ansichtVon", () => {
  it("trennt Ansicht und Schritt", () => {
    expect(ansichtVon("geraet:apple-tv:3")).toEqual({ ansicht: "geraet:apple-tv", teil: 3 });
    expect(ansichtVon("privatsphaere:2")).toEqual({ ansicht: "privatsphaere", teil: 2 });
    expect(ansichtVon("bibliotheken")).toEqual({ ansicht: "bibliotheken", teil: 0 });
  });
  it("istAnleitung und anleitungSlug", () => {
    expect(istAnleitung("geraet:lg")).toBe(true);
    expect(istAnleitung("privatsphaere")).toBe(true);
    expect(istAnleitung("guide")).toBe(false);
    expect(anleitungSlug("geraet:lg")).toBe("lg");
    expect(anleitungSlug("privatsphaere")).toBe("privatsphaere");
    expect(anleitungSlug("fertig")).toBeNull();
  });
});

describe("Hilfen", () => {
  it("stufe und ersterNachWahl", () => {
    expect(stufe("geraet:lg:2")).toBe(3);
    expect(stufe("fertig")).toBe(9);
    expect(stufe("sammlungen")).toBe(6);
    expect(stufe("geraet:lg")).toBe(3);
    expect(stufe("privatsphaere")).toBe(4);
    expect(ersterNachWahl(["lg", "apple-tv"])).toBe("geraet:lg:1");
    expect(ersterNachWahl([])).toBeNull();
  });
  it("sichererPfad lässt nur Pfade im Guide zu", () => {
    expect(sichererPfad("/geraete/lg")).toBe("/geraete/lg");
    for (const p of ["//evil.com", "/\\evil.com", "https://evil.com", "evil", "/a b", undefined]) expect(sichererPfad(p)).toBeNull();
  });
  it("sichererPfad: was durchkommt, bleibt immer auf dem Guide (kein offener Redirect)", () => {
    const tricks = ["/\tevil.com", "/\n/evil.com", "\\/evil.com", "javascript:alert(1)", "/%2F%2Fevil.com", "/.//evil.com", "/x?next=//evil.com", "/\u2028//evil.com", ["/hilfe"], "/@evil.com", "/hilfe#//evil.com"];
    for (const p of tricks) {
      const r = sichererPfad(p);
      if (r !== null) expect(new URL(r, "https://guide.test").origin, String(p)).toBe("https://guide.test");
    }
    expect(sichererPfad(["/hilfe"])).toBeNull();
    expect(sichererPfad("/\tevil.com")).toBeNull();
  });
});
