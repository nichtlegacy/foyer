/**
 * Suche für den Dialog in der Kopfzeile. Kein Volltextindex: der Index steckt im HTML jeder Seite, darum nur Titel,
 * Stichwörter (`k`, nah am Inhalt gepflegt: src/content/<sprache>/hilfe.ts, src/content/<sprache>/geraete.ts) und der Kurztext (`x`).
 *
 * Ablauf: Anfrage falten (Groß/klein, Umlaute, ß), in Wörter teilen, Füllwörter weglassen. Jedes Wort wird gegen die Wörter
 * jedes Feldes gehalten: genau > Anfang > gleicher Wortstamm > Teilwort > Tippfehler (Damerau-Levenshtein, ab 4 Zeichen 1, ab 8
 * Zeichen 2 Fehler). Gewicht Titel 4 > Stichwörter 2 > Kurztext 1 > Bereich 0,6. Alle Wörter müssen passen; passt keine Seite
 * zu allen, zählen Seiten mit einem Teil der Wörter. Zusammengeschrieben (firetv, directplay, e-book) passt gegen die
 * zusammengezogenen Felder.
 */
export interface Treffer {
  /** Titel */
  t: string;
  /** Bereich, z. B. "Anleitung · Fernseher" */
  s: string;
  /** Stichwörter: Synonyme, Umgangssprache, englische Begriffe */
  k?: string;
  /** Kurztext, wird unter dem Titel gezeigt */
  x?: string;
  href: string;
  /** Markenzeichen-ID oder Lucide-Name für das Symbol */
  icon?: string;
  /** Erscheint im leeren Suchfeld unter „Häufig gesucht“, kleinere Zahl zuerst */
  top?: number;
}

export const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");

export function dist(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** Füllwörter, die nichts eingrenzen („mein Film ruckelt“, „englisch statt deutsch“). Nur weggelassen, wenn andere Wörter bleiben. */
const FUELL = new Set(
  "ich mein meine meinem meinen meiner der die das den dem des ein eine einen und oder ist sind wie was wo warum wieso wenn auf am im in an zu zum zur mit bei von fur kann nicht kein keine statt auch nur noch schon wird da hab habe hat".split(" "),
);

const ENDUNGEN = ["ungen", "ung", "ern", "en", "er", "es", "em", "e", "n", "s", "t"];
/** Grober Wortstamm: häufige deutsche Endungen ab, mindestens 4 Zeichen bleiben (ruckelt, ruckeln, ruckeln → ruckel) */
const stamm = (w: string) => {
  for (const e of ENDUNGEN) if (w.length - e.length >= 4 && w.endsWith(e)) return w.slice(0, -e.length);
  return w;
};

const woerter = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/** ae → a, oe → o, ue → u: wer „laedt“ tippt, meint „lädt“, das gefaltet „ladt“ heißt. */
const varianten = (w: string) => {
  const v = w.replace(/ae|oe|ue/g, (m) => m[0]);
  return v === w ? [w] : [w, v];
};

/** Wie gut passt Anfragewort `q` auf das gefaltete Wort `w`? [Güte 0 bis 1, Beginn, Ende] des Treffers in `w`, sonst null. */
function passt(q: string, w: string): [number, number, number] | null {
  if (w === q) return [1, 0, w.length];
  if (w.startsWith(q)) return [0.9, 0, q.length];
  if (q.length >= 4) {
    const a = stamm(q);
    if (a.length >= 4 && a === stamm(w)) return [0.85, 0, w.length];
  }
  const i = q.length >= 3 ? w.indexOf(q) : -1;
  if (i > 0) return [0.5, i, i + q.length];
  if (q.length >= 4 && q[0] === w[0]) {
    const erlaubt = q.length >= 8 ? 2 : 1;
    let e = erlaubt + 1;
    // Ab 6 Zeichen auch gegen den Anfang längerer Wörter (angefangene Eingabe), kürzer nur gegen das ganze Wort („anime“ ≠ „anmelden“)
    if (q.length < 6) e = Math.min(e, dist(q, w));
    else for (let l = q.length - 1; l <= q.length + 1; l++) e = Math.min(e, dist(q, w.slice(0, l)));
    if (e <= erlaubt) return [0.7 - e * 0.15, 0, w.length];
  }
  return null;
}

const FELDER = [
  { f: "t", gewicht: 4 },
  { f: "k", gewicht: 2 },
  { f: "x", gewicht: 1 },
  { f: "s", gewicht: 0.6 },
] as const;

interface Vorbereitet {
  /** je Feld: gefaltete Wörter und der Text ohne Trennzeichen */
  felder: { gewicht: number; w: string[]; kompakt: string; text: string }[];
  titel: string;
}
const cache = new WeakMap<Treffer, Vorbereitet>();
function vorbereitet(it: Treffer): Vorbereitet {
  let v = cache.get(it);
  if (!v) {
    v = {
      felder: FELDER.map(({ f, gewicht }) => {
        const roh = it[f] ?? "";
        const w = woerter(roh);
        return { gewicht, w, kompakt: w.join(""), text: w.join(" ") };
      }),
      titel: fold(it.t),
    };
    cache.set(it, v);
  }
  return v;
}

/** Wörter der Anfrage: gefaltet, ohne Füllwörter und Einzelbuchstaben, außer es bliebe nichts übrig. */
export function anfrageWoerter(q: string): string[] {
  const alle = woerter(q);
  for (const ok of [(w: string) => !FUELL.has(w) && w.length > 1, (w: string) => w.length > 1, () => true]) {
    const r = alle.filter(ok);
    if (r.length) return r;
  }
  return [];
}

interface Wertung {
  punkte: number;
  /** Wie viele Anfragewörter passen */
  passend: number;
  alle: boolean;
}

function wertung(qs: string[], q: string, it: Treffer): Wertung {
  const v = vorbereitet(it);
  let punkte = 0;
  let passend = 0;
  for (const wort of qs) {
    let best = 0;
    for (const variante of varianten(wort))
      for (const { gewicht, w } of v.felder)
        for (const x of w) {
          const p = passt(variante, x);
          if (p) best = Math.max(best, p[0] * gewicht);
        }
    if (best) {
      punkte += best;
      passend++;
    }
  }
  const alle = passend === qs.length;
  const ws = woerter(q);
  const text = ws.join(" ");
  // Zusammengeschrieben (firetv, directplay, e-book): die ganze Anfrage ohne Trennzeichen gegen die Felder
  const kompakt = ws.join("");
  if (!alle && kompakt.length >= 4)
    for (const { gewicht, kompakt: k } of v.felder)
      if (k.includes(kompakt)) return { punkte: Math.max(punkte, 0.8 * gewicht), passend: qs.length, alle: true };
  if (alle) {
    // Nähe und Reihenfolge: ganze Anfrage als Wortfolge (oder zusammengeschrieben) im Titel oder in den Stichwörtern
    if (ws.length > 1)
      for (const { gewicht, text: t, kompakt: k } of v.felder.slice(0, 2)) if (t.includes(text) || k.includes(kompakt)) punkte += gewicht / 2;
    if (v.titel.startsWith(fold(q.trim()))) punkte += 2;
  }
  return { punkte, passend, alle };
}

export function suche(q: string, index: Treffer[], max = 8): Treffer[] {
  const qs = anfrageWoerter(q);
  if (!qs.length) return q.trim() ? [] : index.slice(0, 5);
  const alle = index.map((it) => [wertung(qs, q, it), it] as const).filter(([w]) => w.passend > 0);
  const genau = alle.filter(([w]) => w.alle);
  // Passt keine Seite zu allen Wörtern („4k ruckelt“), zählen die mit den meisten
  const liste = genau.length || qs.length < 2 ? genau : alle.sort((a, b) => b[0].passend - a[0].passend || b[0].punkte - a[0].punkte);
  return liste
    .sort((a, b) => (a[0].alle === b[0].alle ? b[0].punkte - a[0].punkte : a[0].alle ? -1 : 1))
    .slice(0, max)
    .map(([, it]) => it);
}

/** Vorschläge für das leere Suchfeld: Einträge mit `top`, kleinste Zahl zuerst. Feste Reihenfolge, Server und Client sehen dasselbe. */
export const haeufig = (index: Treffer[]): Treffer[] => index.filter((i) => i.top !== undefined).sort((a, b) => a.top! - b.top!);

/** Stichwort, über das ein Treffer gefunden wurde, wenn Titel und Kurztext nichts zeigen (z. B. „buffert“ → „buffering“). */
export function fundstelle(q: string, it: Treffer): string | undefined {
  const qs = anfrageWoerter(q);
  if (!qs.length || [it.t, it.x ?? ""].some((t) => markiere(t, q).some(([, m]) => m))) return undefined;
  for (const wort of (it.k ?? "").split(/\s+/).filter(Boolean)) {
    const f = fold(wort);
    if (qs.some((w) => varianten(w).some((v) => passt(v, f)))) return wort;
  }
  return undefined;
}

/** Text in Stücke teilen, die zur Anfrage passen: [Text, markiert][]. Nur die Anzeige; Reihenfolge der Stücke ergibt wieder den Text. */
export function markiere(text: string, q: string): [string, boolean][] {
  const qs = anfrageWoerter(q).flatMap(varianten);
  if (!qs.length) return [[text, false]];
  const aus: [string, boolean][] = [];
  const add = (s: string, m: boolean) => s && (aus.length && aus[aus.length - 1][1] === m ? (aus[aus.length - 1][0] += s) : aus.push([s, m]));
  for (const teil of text.split(/([\p{L}\p{N}]+)/u)) {
    const f = fold(teil);
    // Position im gefalteten Wort → Position im Original (ß wird zu ss, also länger)
    const pos: number[] = [];
    [...teil].forEach((c, i) => [...fold(c)].forEach(() => pos.push(i)));
    pos.push([...teil].length);
    let treffer: [number, number] | null = null;
    if (/[\p{L}\p{N}]/u.test(teil)) {
      for (const wort of qs) {
        const p = passt(wort, f);
        if (p && (!treffer || p[2] - p[1] > treffer[1] - treffer[0])) treffer = [p[1], p[2]];
      }
    }
    if (!treffer) add(teil, false);
    else {
      const z = [...teil];
      const [a, b] = [pos[treffer[0]] ?? 0, pos[treffer[1]] ?? z.length];
      add(z.slice(0, a).join(""), false);
      add(z.slice(a, b).join(""), true);
      add(z.slice(b).join(""), false);
    }
  }
  return aus;
}
