import { normalisiereHex } from "./akzent";
import { MERKMALE, type BibliothekTyp, type BibliothekYaml, type Merkmal } from "./bibliotheken";
import type { Abschnitt, Werte } from "./einstellungen";
import type { Auswahl } from "./formular";
import { titelSchluessel } from "./sammlungen";

/**
 * Entwürfe der Einstellungsseite (src/app/admin/einstellungen/): was in den Feldern steht, und die Umwandlung von und zu den
 * gespeicherten Werten (src/lib/einstellungen.ts). Rein und ohne React, damit es sich testen lässt.
 */

// --- Grenzen (wie die Schemas in src/server/instanz.ts) ---------------------------------------------------------------

export const GRENZEN = { name: 60, hinweis: 1000, kurz: 200, text: 2000, qualitaet: 100, ausblenden: 500, oben: 100 } as const;

// --- Fehlerpfade -------------------------------------------------------------------------------------------------------

/**
 * Pfade aus `Ergebnis.felder` (`bibliotheken.0.bis`, `hinweise.start`, bei zu großen Werten nur der Abschnitt) als Pfade innerhalb
 * des Abschnitts (`0.bis`, `start`); der ganze Abschnitt ist der leere Pfad. Pfade anderer Abschnitte fallen weg, `allgemein`
 * kommt aus der Gesamtprüfung auch ohne Vorsilbe (`name`).
 */
export function pfadFehler(felder: readonly string[] | undefined, abschnitt: Abschnitt): Set<string> {
  const aus = new Set<string>();
  for (const f of felder ?? []) {
    if (f === abschnitt) aus.add("");
    else if (f.startsWith(`${abschnitt}.`)) aus.add(f.slice(abschnitt.length + 1));
    else if (abschnitt === "allgemein" && (f === "name" || f === "akzent")) aus.add(f);
  }
  return aus;
}

// --- Allgemein ---------------------------------------------------------------------------------------------------------

export interface AllgemeinEntwurf {
  name: string;
  /** Text im Farbfeld; leer = Standardfarbe */
  akzent: string;
}

export const allgemeinEntwurf = (w: Werte["allgemein"]): AllgemeinEntwurf => ({ name: w.name ?? "", akzent: w.akzent ?? "" });

const akzentWert = (text: string): string | null => (text.trim() === "" ? null : (normalisiereHex(text) ?? text));

/**
 * Gespeichert wird nur, was von foyer.yaml abweicht (je Feld überlagert): ein Feld, das dasselbe sagt wie foyer.yaml, bleibt weg und folgt
 * damit späteren Änderungen dort. Leerer Name = der aus foyer.yaml. Leerer Akzent heißt ausdrücklich „Standardfarbe“ (`null`) und
 * übersteuert eine Farbe aus foyer.yaml. Nur für gültige Entwürfe.
 */
export function allgemeinWerte(e: AllgemeinEntwurf, yaml: AllgemeinEntwurf): Werte["allgemein"] {
  const name = e.name.trim();
  const akzent = akzentWert(e.akzent);
  return { ...(name !== "" && name !== yaml.name.trim() && { name }), ...(akzent !== akzentWert(yaml.akzent) && { akzent }) };
}

/** Der Entwurf sagt dasselbe wie foyer.yaml: Speichern wäre ein Überschreiben ohne Wirkung, dann genügt Zurücksetzen */
export const allgemeinEntsprichtYaml = (e: AllgemeinEntwurf, yaml: AllgemeinEntwurf): boolean => Object.keys(allgemeinWerte(e, yaml)).length === 0;

export const akzentUngueltig = (e: AllgemeinEntwurf) => e.akzent.trim() !== "" && normalisiereHex(e.akzent) === null;
export const allgemeinUngueltig = (e: AllgemeinEntwurf) => akzentUngueltig(e) || e.name.length > GRENZEN.name;

// --- Gerade läuft ------------------------------------------------------------------------------------------------------

/** Beide Schalter, immer in derselben Reihenfolge: der Vergleich mit foyer.yaml läuft über den JSON-Text */
export const liveWerte = (e: Werte["live"]): Werte["live"] => ({ anzeigen: e.anzeigen, alleStreams: e.alleStreams });

// --- Hinweise ----------------------------------------------------------------------------------------------------------

export const HINWEIS_ORTE = ["start", "bibliothek", "wuensche", "hilfe"] as const;
export type HinweisOrt = (typeof HINWEIS_ORTE)[number];
export type HinweiseEntwurf = Record<HinweisOrt, string>;

export const hinweiseEntwurf = (w: Werte["hinweise"]): HinweiseEntwurf => ({ start: w.start ?? "", bibliothek: w.bibliothek ?? "", wuensche: w.wuensche ?? "", hilfe: w.hilfe ?? "" });
/** Wie der Server speichert: ohne Leerraum am Rand, leere Texte fallen weg. So gleicht „Hallo “ dem „Hallo“ aus foyer.yaml. */
export const hinweiseWerte = (e: HinweiseEntwurf): Werte["hinweise"] => Object.fromEntries(HINWEIS_ORTE.flatMap((o) => (e[o].trim() === "" ? [] : [[o, e[o].trim()]])));
export const hinweiseUngueltig = (e: HinweiseEntwurf) => HINWEIS_ORTE.some((o) => e[o].length > GRENZEN.hinweis);

// --- Bibliotheken ------------------------------------------------------------------------------------------------------

export interface PlexBibliothek {
  id: number;
  name: string;
  typ: BibliothekTyp;
  anzahl: number | null;
}

export interface BibEintrag {
  name: string;
  /** `null`: in Plex nicht gefunden (Eintrag nur aus der Konfiguration) */
  typ: BibliothekTyp | null;
  anzahl: number | null;
  sichtbar: boolean;
  karussell: boolean;
  zuletzt: boolean;
  standard: boolean;
  kurz: string;
  text: string;
  qualitaet: string;
  bis: "" | "1080" | "2160";
  merkmale: Merkmal[];
}

export interface BibEntwurf {
  /** In der Reihenfolge der Oberfläche */
  liste: BibEintrag[];
  /** Einträge ohne Bibliothek in Plex: bleiben gespeichert, bis man sie entfernt */
  fehlend: BibEintrag[];
}

const istMusik = (typ: BibliothekTyp | null) => typ === "artist";

const eintragAus = (y: BibliothekYaml | undefined, name: string, typ: BibliothekTyp | null, anzahl: number | null): BibEintrag => ({
  name,
  typ,
  anzahl,
  sichtbar: !(y?.ausblenden ?? false),
  // Ohne Angabe zeigt Foyer Film- und Serienbibliotheken im Karussell und in „Zuletzt hinzugefügt“, Musik nie (src/lib/bibliotheken.ts)
  karussell: !istMusik(typ) && (y?.karussell ?? true),
  zuletzt: !istMusik(typ) && (y?.zuletzt ?? true),
  standard: y?.standard ?? false,
  kurz: y?.kurz ?? "",
  text: y?.text ?? "",
  qualitaet: y?.qualitaet ?? "",
  bis: y?.bis ? (String(y.bis) as "1080" | "2160") : "",
  merkmale: [...(y?.merkmale ?? [])],
});

/**
 * Entwurf aus der wirksamen Liste und den Bibliotheken aus Plex. Reihenfolge wie auf der Website: erst die Einträge der Liste, dann die
 * übrigen in der Reihenfolge von Plex. Gleiche Namen in Plex zählen einmal (die Konfiguration kennt Bibliotheken nur nach Titel).
 */
export function bibEntwurf(yaml: readonly BibliothekYaml[], plex: readonly PlexBibliothek[]): BibEntwurf {
  const nachName = new Map<string, PlexBibliothek>();
  for (const p of plex) if (!nachName.has(p.name)) nachName.set(p.name, p);
  const gesehen = new Set<string>();
  const liste: BibEintrag[] = [];
  const fehlend: BibEintrag[] = [];
  for (const y of yaml) {
    if (gesehen.has(y.name)) continue;
    gesehen.add(y.name);
    const p = nachName.get(y.name);
    (p ? liste : fehlend).push(eintragAus(y, y.name, p?.typ ?? null, p?.anzahl ?? null));
  }
  for (const p of nachName.values()) if (!gesehen.has(p.name)) liste.push(eintragAus(undefined, p.name, p.typ, p.anzahl));
  return { liste, fehlend };
}

/**
 * Die ganze Liste, wie sie gespeichert wird (der Abschnitt ersetzt die Liste aus foyer.yaml). Was dem Standard entspricht, bleibt
 * ungesetzt (Karussell und Zuletzt an), Musik bekommt dazu nie eine Angabe, weil sie dort nie erscheint. Texte ohne Leerraum am Rand,
 * wie der Server sie speichert.
 */
export function bibWerte(e: BibEntwurf): BibliothekYaml[] {
  return [...e.liste, ...e.fehlend].map((b) => ({
    name: b.name,
    ...(b.kurz.trim() && { kurz: b.kurz.trim() }),
    ...(b.text.trim() && { text: b.text.trim() }),
    ...(b.bis && !istMusik(b.typ) && { bis: Number(b.bis) as 1080 | 2160 }),
    ...(b.qualitaet.trim() && !istMusik(b.typ) && { qualitaet: b.qualitaet.trim() }),
    standard: b.standard,
    ...(!istMusik(b.typ) && !b.karussell && { karussell: false }),
    ...(!istMusik(b.typ) && !b.zuletzt && { zuletzt: false }),
    merkmale: MERKMALE.filter((m) => b.merkmale.includes(m)),
    ausblenden: !b.sichtbar,
  }));
}

export const bibUngueltig = (e: BibEntwurf) => [...e.liste, ...e.fehlend].some((b) => b.kurz.length > GRENZEN.kurz || b.text.length > GRENZEN.text || b.qualitaet.length > GRENZEN.qualitaet);

// --- Sammlungen --------------------------------------------------------------------------------------------------------

/**
 * Die gespeicherten Titel auf die Titel aus Plex abbilden (Schreibweise egal, wie auf der Website); was es in Plex nicht (mehr) gibt,
 * bleibt unverändert in der Auswahl und wird mitgespeichert. Doppelte (gleicher Titel in anderer Schreibweise) zählen einmal.
 */
export function sammlungenEntwurf(w: Werte["sammlungen"], titel: readonly string[]): Auswahl {
  const nachSchluessel = new Map(titel.map((t) => [titelSchluessel(t), t]));
  const bilde = (liste: readonly string[]) => {
    const gesehen = new Set<string>();
    return liste.flatMap((t) => {
      const k = titelSchluessel(t);
      if (gesehen.has(k)) return [];
      gesehen.add(k);
      return [nachSchluessel.get(k) ?? t];
    });
  };
  const ausblenden = bilde(w.ausblenden);
  // Ausgeblendet schlägt angepinnt (wie auf der Website): ein Titel in beiden Listen ist hier nur ausgeblendet, „Pin lösen“ kann ihn so nie zeigen
  const weg = new Set(ausblenden.map(titelSchluessel));
  return { ausblenden, oben: bilde(w.oben).filter((t) => !weg.has(titelSchluessel(t))) };
}

export const sammlungenWerte = (a: Auswahl): Werte["sammlungen"] => ({ ausblenden: [...a.ausblenden], oben: [...a.oben] });

/**
 * Der Entwurf sagt dasselbe wie foyer.yaml: dieselben Titel ausgeblendet (die Reihenfolge dort bedeutet nichts, sie ändert sich schon durch
 * Aus- und wieder Einblenden) und dieselben angepinnt, in derselben Reihenfolge. Die Schreibweise der Titel zählt nicht.
 */
export function sammlungenEntsprichtYaml(a: Auswahl, yaml: Auswahl): boolean {
  // Schreibweise egal, wie überall bei Sammlungstiteln (auch bei Titeln, die es in Plex nicht gibt und die deshalb niemand angleicht)
  const k = (l: readonly string[]) => l.map(titelSchluessel);
  return JSON.stringify(k(a.ausblenden).sort()) === JSON.stringify(k(yaml.ausblenden).sort()) && JSON.stringify(k(a.oben)) === JSON.stringify(k(yaml.oben));
}

/** Gespeicherte Titel, die es in Plex nicht gibt */
export const unbekannteTitel = (a: Auswahl, titel: readonly string[]): number => {
  const bekannt = new Set(titel);
  return a.ausblenden.filter((t) => !bekannt.has(t)).length + a.oben.filter((t) => !bekannt.has(t)).length;
};

// --- Entwurf und Stand des Servers -------------------------------------------------------------------------------------

export interface Abgleich<E> {
  /** Letzter bekannter Stand des Servers */
  basis: E;
  entwurf: E;
  /** Revision, gegen die gespeichert wird */
  rev: number;
  /** Zuletzt gesehener Stand der Props (Revision und Inhalt) */
  schluessel: string;
}

export const geaendert = <E>(a: { basis: E; entwurf: E }) => JSON.stringify(a.basis) !== JSON.stringify(a.entwurf);

export const serverSchluessel = <E>(rev: number, basis: E) => `${rev}|${JSON.stringify(basis)}`;

/**
 * Neue Props vom Server (nach `refresh()` oder beim Neuladen): Ohne ungespeicherte Änderungen übernimmt der Entwurf den neuen Stand samt
 * Revision. Mit ungespeicherten Änderungen bleibt der Entwurf stehen und die Revision die alte: Speichern ergibt dann einen Konflikt statt
 * still fremde Änderungen zu überschreiben. Andere Karten sind nie betroffen, jede Karte hat ihren eigenen Abgleich.
 */
export function uebernimmStand<E>(a: Abgleich<E>, rev: number, basis: E): Abgleich<E> {
  const schluessel = serverSchluessel(rev, basis);
  if (schluessel === a.schluessel) return a;
  // Entwurf gleich dem neuen Stand (dieselbe Änderung kam von woanders): nichts Ungespeichertes mehr, also auch die neue Revision
  return geaendert(a) && geaendert({ basis, entwurf: a.entwurf }) ? { ...a, basis, schluessel } : { basis, entwurf: basis, rev, schluessel };
}

/** „Stand des Servers übernehmen“ nach einem Konflikt: der Entwurf dieser Karte ist verworfen, es gilt der Stand der Props samt Revision */
export const verwirfEntwurf = <E>(rev: number, basis: E): Abgleich<E> => ({ basis, entwurf: basis, rev, schluessel: serverSchluessel(rev, basis) });

/** Nach erfolgreichem Speichern: der gesendete Entwurf ist jetzt der Stand des Servers (Änderungen während des Speicherns bleiben Entwurf) */
export const nachSpeichern = <E>(a: Abgleich<E>, gesendet: E, rev: number): Abgleich<E> => ({ ...a, basis: gesendet, rev });

/** Nach dem Zurücksetzen gilt der Stand aus foyer.yaml, ein offener Entwurf ist verworfen */
export const nachZuruecksetzen = <E>(a: Abgleich<E>, yaml: E, rev: number): Abgleich<E> => ({ ...a, basis: yaml, entwurf: yaml, rev });

/**
 * Läuft die Seite über eine andere Adresse als `FOYER_PUBLIC_URL`? Dann weist der Server jedes Speichern ab (Origin-Prüfung, docs/security-design.md):
 * die Seite sagt es vorher. Ohne konfigurierte Adresse (Testdaten) oder ohne bekannte aktuelle Adresse (Server-Render) gibt es keinen Hinweis.
 */
export const adresseFalsch = (oeffentlich: string | null, aktuell: string | null): boolean => !!oeffentlich && !!aktuell && oeffentlich !== aktuell;
