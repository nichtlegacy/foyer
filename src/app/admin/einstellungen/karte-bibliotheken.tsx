"use client";

import { ChevronRight, Info, Music } from "lucide-react";
import { useMemo } from "react";
import { ART } from "@/components/arten";
import { Abschnittskarte, Schalter, Segmente, Sortierliste, Textbereich, Textfeld, type SortierEintrag } from "@/components/formular";
import { useSprache } from "@/components/sprache-kontext";
import { MERKMALE, type BibliothekYaml, type Merkmal } from "@/lib/bibliotheken";
import type { AbschnittStand } from "@/lib/einstellungen";
import { bibEntwurf, bibUngueltig, bibWerte, GRENZEN, type BibEintrag, type BibEntwurf, type PlexBibliothek } from "@/lib/einstellungen-formular";
import css from "./einstellungen.module.css";
import { useAbschnitt } from "./use-abschnitt";

/** Zeichen je Art wie überall (src/components/arten.ts): Anime über das Merkmal, sonst Film, Serie; Musik neutral */
function ArtIcon({ b }: { b: BibEintrag }) {
  if (b.typ === "artist") return <Music aria-hidden style={{ color: "var(--sub)" }} />;
  const art = b.merkmale.includes("anime") ? ART.anime : b.typ === "movie" ? ART.filme : ART.serien;
  return <art.Icon aria-hidden style={{ color: art.farbe }} />;
}

export function KarteBibliotheken({ stand, gesperrt, plex, plexOk }: { stand: AbschnittStand<"bibliotheken">; gesperrt: boolean; plex: readonly PlexBibliothek[]; plexOk: boolean }) {
  const { t, f } = useSprache();
  const te = t.admin.einstellungen;
  const tb = te.bibliotheken;
  const serverBasis = useMemo(() => bibEntwurf(stand.wirksam, plex), [stand.wirksam, plex]);
  const yaml = useMemo(() => bibEntwurf(stand.yaml, plex), [stand.yaml, plex]);
  // Ohne frische Antwort von Plex ist die Liste leer oder ein alter Stand: gespeichert gälten Einträge als „nicht gefunden“ oder neue Bibliotheken fehlten
  const ohnePlex = !plexOk;
  // Die Plex-Sperre gilt für Felder und Speichern. „Zurücksetzen“ bleibt: es ist der Ausweg aus einer ungültigen gespeicherten Liste und braucht Plex nicht
  const sperre = gesperrt || ohnePlex;
  const k = useAbschnitt({ abschnitt: "bibliotheken", stand, serverBasis, yaml, zuWerte: (e: BibEntwurf): BibliothekYaml[] => bibWerte(e), gesperrt });
  const e = k.entwurf;

  const aendere = (name: string, teil: Partial<BibEintrag>) => k.setze((v) => ({ ...v, liste: v.liste.map((b) => (b.name === name ? { ...b, ...teil } : b)) }));
  const merkmal = (b: BibEintrag, m: Merkmal, an: boolean) => aendere(b.name, { merkmale: an ? [...b.merkmale, m] : b.merkmale.filter((x) => x !== m) });
  const zeilenFehler = (i: number) => [...k.fehler].some((p) => p === String(i) || p.startsWith(`${i}.`));

  const eintraege: SortierEintrag[] = e.liste.map((b) => ({
    id: b.name,
    label: b.name,
    icon: <ArtIcon b={b} />,
    meta: [b.typ ? tb.art[b.typ] : "", b.anzahl !== null ? tb.titelAnzahl(f.zahl(b.anzahl)) : ""].filter(Boolean).join(" · "),
  }));

  const kopf = (_: SortierEintrag, i: number) => {
    const b = e.liste[i];
    return <Schalter label={tb.sichtbar} kurz={b.sichtbar ? tb.sichtbarKurz : tb.ausgeblendet} an={b.sichtbar} onChange={(sichtbar) => aendere(b.name, { sichtbar })} gesperrt={sperre} />;
  };

  const zeile = (item: SortierEintrag, i: number) => {
    const b = e.liste[i];
    const musik = b.typ === "artist";
    return (
      <>
        <details className={css.mehr}>
          <summary>
            <ChevronRight aria-hidden />
            {tb.mehr}
          </summary>
          <div className={css.mehrKoerper}>
            {musik ? (
              <p className={css.klein}>{tb.keineAnzeige}</p>
            ) : (
              <>
                <Schalter label={tb.karussell} an={b.karussell} onChange={(karussell) => aendere(b.name, { karussell })} gesperrt={sperre} />
                <Schalter label={tb.zuletzt} an={b.zuletzt} onChange={(zuletzt) => aendere(b.name, { zuletzt })} gesperrt={sperre} />
              </>
            )}
            <Schalter label={tb.standard.label} hilfe={tb.standard.hilfe} an={b.standard} onChange={(standard) => aendere(b.name, { standard })} gesperrt={sperre} />
            <Textfeld label={tb.kurz.label} hilfe={tb.kurz.hilfe} wert={b.kurz} onChange={(kurz) => aendere(b.name, { kurz })} max={GRENZEN.kurz} zaehler={te.zaehler} gesperrt={sperre} />
            <Textbereich label={tb.text.label} hilfe={tb.text.hilfe} wert={b.text} onChange={(text) => aendere(b.name, { text })} max={GRENZEN.text} zaehler={te.zaehler} zeilen={3} gesperrt={sperre} />
            {!musik && (
              <>
                <Segmente
                  legende={tb.bis.legende}
                  optionen={[
                    { wert: "", label: tb.bis.keine },
                    { wert: "1080", label: tb.bis.p1080 },
                    { wert: "2160", label: tb.bis.p2160 },
                  ]}
                  wert={b.bis}
                  onChange={(bis) => aendere(b.name, { bis })}
                  gesperrt={sperre}
                />
                <Textfeld label={tb.qualitaet.label} hilfe={tb.qualitaet.hilfe} wert={b.qualitaet} onChange={(qualitaet) => aendere(b.name, { qualitaet })} max={GRENZEN.qualitaet} zaehler={te.zaehler} gesperrt={sperre} />
              </>
            )}
            <fieldset className={css.merkmale}>
              <legend>{tb.merkmale.legende}</legend>
              <p className={css.klein}>{tb.merkmale.hilfe}</p>
              {MERKMALE.map((m) => (
                <Schalter key={m} label={m === "4k" ? tb.merkmale.m4k : m === "anime" ? tb.merkmale.anime : tb.merkmale.experimentell} an={b.merkmale.includes(m)} onChange={(an) => merkmal(b, m, an)} gesperrt={sperre} />
              ))}
            </fieldset>
          </div>
        </details>
        {zeilenFehler(i) && <p className={css.zeilenFehler}>{te.feldUngueltig}</p>}
      </>
    );
  };

  return (
    <Abschnittskarte id="bibliotheken" titel={tb.titel} beschreibung={tb.hilfe} {...k.karte(bibUngueltig(e) || ohnePlex)}>
      <p className={`note ${css.ohneRand}`}>
        <Info aria-hidden />
        <span>{te.keineSperre}</span>
      </p>
      {ohnePlex && (
        <p className={`note ${css.ohneRand}`} role="status">
          <Info aria-hidden />
          <span>{te.bibliothekenGesperrt}</span>
        </p>
      )}
      <Sortierliste
        beschriftung={tb.reihenfolge}
        eintraege={eintraege}
        texte={tb.sortieren}
        gesperrt={sperre}
        onChange={(ids) => k.setze((v) => ({ ...v, liste: ids.map((id) => v.liste.find((b) => b.name === id)!) }))}
        extra={zeile}
        kopf={kopf}
      />
      {/* Antwortet Plex nicht, ist nichts „nicht gefunden“: der Hinweis oben erklärt die Sperre */}
      {!ohnePlex && e.fehlend.length > 0 && (
        <div className={css.fehlend}>
          <h3>{tb.fehlend.titel}</h3>
          <p className={css.klein}>{tb.fehlend.hilfe}</p>
          <ul>
            {e.fehlend.map((b) => (
              <li key={b.name}>
                <span>{b.name}</span>
                <button type="button" className="btn text" disabled={sperre} aria-label={tb.fehlend.entfernen(b.name)} onClick={() => k.setze((v) => ({ ...v, fehlend: v.fehlend.filter((x) => x.name !== b.name) }))}>
                  {te.bibliotheken.fehlend.entfernenKurz}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Abschnittskarte>
  );
}
