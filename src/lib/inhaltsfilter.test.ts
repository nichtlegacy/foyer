import { describe, expect, it } from "vitest";
import { entschluesselt, filterAusAttributen, filterSchluessel, istLeer, keinFilter, KEIN_FILTER, parseFilter } from "./inhaltsfilter";

describe("parseFilter", () => {
  it("leer: kein Filter", () => {
    expect(parseFilter("")).toEqual({ ohne: [], gesperrt: false });
    expect(parseFilter("  ")).toEqual({ ohne: [], gesperrt: false });
  });
  it("label!= mit einem oder mehreren Werten, Reihenfolge und Schreibweise egal", () => {
    expect(parseFilter("label!=4K")).toEqual({ ohne: ["4k"], gesperrt: false });
    expect(parseFilter("label!=4KRemux,4K")).toEqual(parseFilter("label!=4K,4KRemux"));
    expect(parseFilter("label!=4KRemux,4K").ohne).toEqual(["4k", "4kremux"]);
  });
  it("mehrere Bedingungen durch | und & (auch als &amp;)", () => {
    expect(parseFilter("label!=a|label!=b").ohne).toEqual(["a", "b"]);
    expect(parseFilter("label!=a&label!=b").ohne).toEqual(["a", "b"]);
    expect(parseFilter("label!=a&amp;label!=b").ohne).toEqual(["a", "b"]);
  });
  it("prozentkodierte Werte", () => {
    expect(parseFilter("label!=Kids%20Only").ohne).toEqual(["kids only"]);
  });
  it("nicht auswertbar → gesperrt: Altersfreigabe, Einschluss, andere Operatoren, kaputte Werte", () => {
    for (const roh of ["contentRating=G,PG", "label=Familie", "contentRating!=R", "label!=", "label!=%E0%A4%A", "irgendwas"]) expect(parseFilter(roh).gesperrt, roh).toBe(true);
  });
  it("Ausschluss und nicht Auswertbares zusammen: beides bleibt erhalten", () => {
    expect(parseFilter("label!=4K|contentRating=G")).toEqual({ ohne: ["4k"], gesperrt: true });
  });
});

describe("filterAusAttributen", () => {
  it("je Art: Filme, Fernsehen, Musik; filterAll gilt für alle", () => {
    const f = filterAusAttributen({ filterMovies: "label!=4K", filterTelevision: "", filterMusic: "label!=x", filterAll: "label!=y", filterPhotos: "label!=z" });
    expect(f.movie.ohne).toEqual(["4k", "y"]);
    expect(f.show.ohne).toEqual(["y"]);
    expect(f.artist.ohne).toEqual(["x", "y"]);
  });
  it("ohne Filter: KEIN_FILTER, filterPhotos allein ändert nichts", () => {
    expect(keinFilter(filterAusAttributen({ filterMovies: "", filterPhotos: "label!=z", userID: "1" }))).toBe(true);
  });
  it("unbekanntes filter-Feld mit Wert gilt für alle Arten (gesperrt, wenn nicht lesbar)", () => {
    const f = filterAusAttributen({ filterNeu: "label=X" });
    expect([f.movie.gesperrt, f.show.gesperrt, f.artist.gesperrt]).toEqual([true, true, true]);
  });
});

describe("Hilfen", () => {
  it("entschluesselt, istLeer, Schlüssel", () => {
    expect(entschluesselt("a&amp;b&quot;c")).toBe('a&b"c');
    expect(istLeer(KEIN_FILTER.movie)).toBe(true);
    const schluessel = ["", "label!=-", "label!=x", "label!=a+b", "label!=a,b", "contentRating=G"]
      .map((roh) => filterSchluessel(parseFilter(roh)));
    expect(new Set(schluessel).size).toBe(schluessel.length);
  });
});
