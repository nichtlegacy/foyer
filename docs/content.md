# Writing content (contract for guides and help)

All texts are German; Plex menu names follow in English (`<Ui>Settings</Ui>`). Content lives per language in `src/content/<language>/` (today `de`; for a new language see [translations.md](translations.md)). The contract is checked by `src/content/inhalte.test.ts` (`npm test`).

This document is in English; the texts it describes are German, so its examples stay German.

## Guides

- One device = one entry in `src/lib/geraete.ts` (slug, category, brand surface, order) and one file `src/content/<language>/anleitungen/<slug>.mdx` (title and search words per language in `src/content/<language>/geraete.ts`, entry in the import map `src/content/<language>/index.ts`).
- Images live in `public/anleitungen/<slug>/`, named after the step: `01-menue.webp`, `02-qualitaet.webp`. Format WebP, longest side at most 1800 px (portrait) or 1600 px (landscape), quality 82 (`convert in.png -resize '1600x1800>' -quality 82 out.webp`). Do not embed images from other servers.
- If a file is missing, the page shows "Diese Anleitung entsteht gerade" (this guide is being written).

Structure of a file:

```mdx
export const meta = { lead: "Plex für Samsung-Fernseher (Tizen) einrichten" };

<Schritte>

<Schritt titel="Plex-App installieren" id="app">

Text in Markdown. **Fett** für Menüpunkte, die man antippt, dahinter der englische Name: **Einstellungen** <Ui>Settings</Ui>.

<Bild src="/anleitungen/samsung/01-app.webp" alt="Samsung Smart Hub mit der Plex-App" quelle="mediaclients.wiki" quer />

</Schritt>

<Schritt titel="Empfohlene Einstellungen" id="empfohlen" wichtig>

<Einstellungen>
  <Einstellung name="Qualität automatisch anpassen" ui="Automatically Adjust Quality" wert="Aus" />
</Einstellungen>

</Schritt>

</Schritte>
```

Building blocks (`src/components/mdx.tsx`):

| Block | Purpose |
| --- | --- |
| `<Schritte>` | Frame around all steps, numbered automatically |
| `<Schritt titel id wichtig?>` | One step. `id` short, lowercase, without umlauts, unique per page. `wichtig` highlights the number; use it only for the step with the recommended settings |
| `<Bild src alt quelle? quer?>` | Screenshot. `alt` describes what is shown (at least 8 characters). Give `quelle` if the image is not your own (for example `mediaclients.wiki`). `quer` for television and browser images: it then sits below the text at full width, otherwise to the right |
| `<Ui>` | English menu name as it appears in the app |
| `<Einstellungen>` + `<Einstellung name ui? wert>` | Box with recommended values |
| `<Hinweis>` | A short exception or warning, used sparingly |
| `<PlexWeb>` | Link to Plex Web (`plexWebUrl` from `foyer.yaml`), instead of writing an address in the text |
| `<SeerrLink>` | Link to Seerr (`seerr.url`), only on pages with `dienst: "seerr"` or behind `<MitDienst dienst="seerr">` |
| `<Kurz>` | Help pages: "Kurz gesagt" (in short) at the start, the answer in one or two sentences |

Order, where it makes sense: install the app and sign in, choose the server, quality (open the settings, unlock the maximum, recommended values), device-specific pitfalls (sound, subtitles, autoplay, frame rate), pin libraries. Link to privacy only: the privacy guide (`/geraete/privatsphaere`).

## Help

- One page = one entry in `src/content/hilfe.ts` (structure: `slug`, `bereich`, `siehe`, `dienst`, `extra`, `symptomIcon`), the texts (`titel`, `kurz`, `k`, `extraK`, `symptom`) in `src/content/<language>/hilfe.ts`, one file `src/content/<language>/hilfe/<slug>.mdx` and an entry in the import map `src/content/<language>/index.ts`.
- Areas (`bereich`): `wiedergabe` (playback), `wuensche` (requests), `konto` (account), `geraete` (devices), `stoerungen` (outages).
- If a page depends on an optional service (Seerr), it gets `dienst: "seerr"` in the structure. Without the service the page does not exist: a direct request gives 404, and it is absent from search, overviews and "Weiterlesen" (read more; `hilfeSeiten`). The text is not changed for this. A single reference to such a page in other MDX goes behind `<MitDienst dienst="seerr">` (like `<MitBibliothek>`, for a section or a paragraph; list items as a block of their own).
- Frequent problems additionally get `symptom` (texts in `src/content/<language>/hilfe.ts`, icon as `symptomIcon` in the structure; type `HilfeText` in `src/content/hilfe.ts`). They appear at the top of /hilfe in the "Was ist los?" (what is wrong?) selection, with cause and steps, and link to the full page. At most 8 symptoms. Icon names only from `src/lib/icons.ts` (add one there if it is missing).
- `k` are the search words of the page: what people type instead of the title (colloquial terms, English Plex terms, device names, spelling variants like `ebook e-book`). The search itself handles umlauts, upper/lower case and typos, and mostly word forms too (ruckelt, ruckeln). The same applies to devices in the field `such` in `src/content/<language>/geraete.ts`. The title counts more than `k`, `k` more than `kurz`. The first four pages with `symptom` appear under "Häufig gesucht" (frequently searched) in an empty search field.
- The MDX file contains only the text (title and one-line summary come from `src/content/<language>/hilfe.ts`). Structure with `##`, steps to work through with `<Schritte>`/`<Schritt>` as above. Images in `public/hilfe/<slug>/`.
- Links to guides: `/geraete/<slug>`, to other help pages: `/hilfe/<slug>`.

## Visibility by library

Signed out, nobody sees which libraries exist, and the names of special libraries appear nowhere. Signed in, only what matches the person's own libraries appears (`session.libs`, not hidden); the criteria are the characteristics (`4k`, `anime`, `experimentell`) and `standard` from `foyer.yaml`, never Plex IDs.

- Title, `kurz`, `k` and `symptom` in `src/content/<language>/hilfe.ts` are readable by everyone (list, search, metadata, HTML) and therefore name no library. Search words only for the people concerned go in `extra: { merkmale?, k?, namen? }`: `k` only with a library that has one of the characteristics (without `merkmale` for everyone signed in), `namen: true` adds names and characteristics of the person's own libraries.
- In MDX: `<MitBibliothek merkmal="4k">` or `merkmal={["experimentell", "anime"]}` shows the children only with a library that has one of these characteristics, `<MitBibliothek standard>` only with a default library, `<Angemeldet>` only when signed in, `<Ausgeloggt next="/hilfe/<slug>">` is the notice with "Mit Plex anmelden" for signed-out visitors. `<Bibliotheken />` shows the cards of the person's own libraries. Blocked children are not rendered and appear neither in the HTML nor in the RSC stream.
- Headings that belong to a blocked block go inside the block. List items cannot be blocked individually: put the item as a paragraph of its own behind `<MitBibliothek>`.
- Checked by the leak test (`npm run test:leak`) and `src/lib/zugang.test.ts`.

## Language

The rules for the German interface texts, in short:

- Informal "du" address, short sentences, one statement per sentence. Say what you tap and what happens then.
- No dashes as punctuation, no exclamation marks, no promotional words, no "einfach" (simply) or "ganz leicht" (very easy).
- Invent nothing. Whatever is not certain (a menu name in an app version, the behaviour of a device) is checked or reported as an open question, not guessed.
- Claim nothing about a specific server: no names, domains, libraries, languages, qualities or request rules. What depends on the operator is phrased "hängt vom Server ab" (depends on the server), goes behind `<MitBibliothek>` or `<MitDienst>`, or stays out. The texts call the server "der Server" and never name it; addresses come from `<PlexWeb>` and `<SeerrLink>`.
- The reference to the status (`/#status`) goes only behind `<MitDienst dienst="kuma">`, and every mention of Seerr outside Seerr pages goes behind `<MitDienst dienst="seerr">`. `src/content/inhalte.test.ts` checks both; `src/instanzfrei.test.ts` checks instance references (domains, server names, fixed services).
