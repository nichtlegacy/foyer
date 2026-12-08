import { describe, expect, it } from "vitest";
import { DE } from "@/i18n/test-sprache";
import { aktivitaetNachPerson, dauerText, namen, onboardingStatus, plattformName, proTag, relativ, schrittText, sichererName, teileFreigaben, zaehle } from "./admin";

describe("Onboarding-Stand", () => {
  const leer = { schritt: null, geraete: [], fertig: false, uebersprungen: false };
  it("unterscheidet nie, offen, mittendrin, übersprungen und fertig", () => {
    expect(onboardingStatus(null, DE)).toEqual({ art: "nie", text: "Nie angemeldet" });
    expect(onboardingStatus(leer, DE).art).toBe("offen");
    expect(onboardingStatus({ ...leer, schritt: "geraet:apple-tv:3" }, DE)).toEqual({ art: "schritt", text: "Apple TV, Schritt 3" });
    expect(onboardingStatus({ ...leer, uebersprungen: true }, DE).art).toBe("uebersprungen");
    expect(onboardingStatus({ ...leer, schritt: "fertig", fertig: true }, DE).art).toBe("fertig");
  });
  it("fertig gewinnt gegen übersprungen, übersprungen gegen einen alten Schritt", () => {
    expect(onboardingStatus({ ...leer, fertig: true, uebersprungen: true }, DE).art).toBe("fertig");
    expect(onboardingStatus({ ...leer, schritt: "geraete", uebersprungen: true }, DE).art).toBe("uebersprungen");
  });
  it("benennt Ansichten", () => {
    expect(schrittText("bibliotheken", DE)).toBe("Bibliotheken");
    expect(schrittText("privatsphaere:2", DE)).toBe("Privatsphäre, Schritt 2");
    expect(schrittText("geraete", DE)).toBe("Deine Geräte");
  });
});

describe("Name ohne E-Mail", () => {
  it("lässt Namen mit @ nicht durch", () => {
    expect(sichererName("popcorn", 5, DE.t)).toBe("popcorn");
    expect(sichererName("jemand@example.org", 5, DE.t)).toBe("Nutzer 5");
    expect(sichererName("", 5, DE.t)).toBe("Nutzer 5");
    expect(sichererName(null, 5, DE.t)).toBe("Nutzer 5");
  });
  it("Anzeigename groß, Benutzername nur wenn anders", () => {
    // Tautulli-Standard: friendly_name = username, title = Name im Plex-Konto
    expect(namen({ friendly: "kino", titel: "Klaus Kino", benutzer: "kino" }, 5, DE.t)).toEqual({ name: "Klaus Kino", benutzername: "kino" });
    expect(namen({ friendly: "kino", titel: "", benutzer: "kino" }, 5, DE.t)).toEqual({ name: "kino", benutzername: null });
    expect(namen({ friendly: "Opa", titel: "Klaus Kino", benutzer: "kino" }, 5, DE.t)).toEqual({ name: "Opa", benutzername: "kino" });
    expect(namen({ friendly: "Kino", titel: "", benutzer: "kino" }, 5, DE.t)).toEqual({ name: "Kino", benutzername: null });
    expect(namen({ titel: "a@b.de", benutzer: "x@y.de", guide: "Gast" }, 5, DE.t)).toEqual({ name: "Gast", benutzername: null });
    expect(namen({}, 5, DE.t)).toEqual({ name: "Nutzer 5", benutzername: null });
  });
});

describe("Aktivität je Person", () => {
  const jetzt = 1_000_000_000;
  const t = (tage: number) => jetzt - tage * 86400;
  const w = (userId: number, tage: number, plattform: string, entscheidung: string) => ({ userId, start: t(tage), plattform, entscheidung });

  it("zählt 30 Tage, Anteile und Plattformen je Person", () => {
    const a = aktivitaetNachPerson(
      [w(1, 1, "tvOS", "direct play"), w(1, 2, "tvOS", "direct play"), w(1, 3, "Chrome", "transcode"), w(1, 4, "Safari", "copy"), w(1, 40, "iOS", "transcode"), w(2, 5, "Tizen", "direct play")],
      jetzt,
      DE,
    );
    expect(a.get(1)).toEqual({
      plays: 4,
      plattformen: [{ name: "Apple TV", plays: 2 }, { name: "Browser", plays: 2 }],
      direktPlay: 50,
      direktStream: 25,
      umwandlung: 25,
      sekunden: 0,
    });
    expect(a.get(2)?.plattformen).toEqual([{ name: "Samsung (Tizen)", plays: 1 }]);
    expect(a.has(3)).toBe(false);
  });

  it("kennt Plattformnamen und fällt auf den Rohwert zurück", () => {
    expect(plattformName("Tizen", DE.t)).toBe("Samsung (Tizen)");
    expect(plattformName("PlayStation", DE.t)).toBe("PlayStation");
    expect(plattformName("", DE.t)).toBe("Unbekannt");
    expect(zaehle(["b", "a", "b"], DE.f)).toEqual([{ name: "b", plays: 2 }, { name: "a", plays: 1 }]);
  });
});

describe("Zeit und Tage", () => {
  it("zählt je Kalendertag, ältester zuerst, nur im Fenster", () => {
    const jetzt = Date.parse("2026-11-08T12:00:00+01:00");
    const s = (iso: string) => Date.parse(iso) / 1000;
    expect(proTag([s("2026-11-08T00:10:00+01:00"), s("2026-11-07T23:50:00+01:00"), s("2026-11-07T08:00:00+01:00"), s("2026-11-01T08:00:00+01:00")], jetzt, "Europe/Berlin", 3)).toEqual([0, 2, 1]);
  });
  it("schreibt Dauer kurz", () => {
    expect(dauerText(1800, DE.t)).toBe("30 min");
    expect(dauerText(7200, DE.t)).toBe("2 h");
    expect(dauerText(3_600_000, DE.t)).toBe("1.000 h");
  });
});

describe("relativ", () => {
  const jetzt = Date.parse("2026-11-08T12:00:00+01:00");
  it("rechnet in Kalendertagen", () => {
    expect(relativ(null, jetzt, DE)).toBe("nie");
    expect(relativ(Date.parse("2026-11-08T00:30:00+01:00"), jetzt, DE)).toBe("heute");
    expect(relativ(Date.parse("2026-11-07T23:30:00+01:00"), jetzt, DE)).toBe("gestern");
    expect(relativ(Date.parse("2026-11-03T10:00:00+01:00"), jetzt, DE)).toBe("vor 5 Tagen");
    expect(relativ(Date.parse("2026-05-10T10:00:00+02:00"), jetzt, DE)).toBe("vor 6 Monaten");
    expect(relativ(jetzt + 5 * 86400_000, jetzt, DE)).toBe("heute");
  });
});

describe("Freigaben: Standard zusammenfassen", () => {
  const l = (...ids: number[]) => ids.map((id) => ({ id }));
  it("alle Standard-Bibliotheken: ein Eintrag, der Rest einzeln", () => {
    expect(teileFreigaben(l(1, 2, 5), [1, 2])).toEqual({ standard: l(1, 2), rest: l(5) });
  });
  it("fehlt eine Standard-Bibliothek: alles einzeln", () => {
    expect(teileFreigaben(l(1, 5), [1, 2])).toEqual({ standard: [], rest: l(1, 5) });
  });
  it("ohne Standard-Bibliotheken fasst nichts zusammen", () => {
    expect(teileFreigaben(l(1, 2), [])).toEqual({ standard: [], rest: l(1, 2) });
  });
});
