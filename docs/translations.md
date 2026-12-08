# Adding a language

Foyer is German and prepared for more languages (there is no second one yet). Everything visible lives in two places per language: the interface dictionary and the content. Structures are the same for all languages: slugs, order, services, characteristics (`src/lib/geraete.ts`, `src/content/hilfe.ts`).

## Layout

- `src/i18n/de.ts`: the dictionary, nested by area. Values are texts or small functions (plurals, inserted values). `Texte = typeof de` is the contract every other language has to fulfil.
- `src/i18n/index.ts`: `erzeuge(locale, zeitzone)` returns `{ locale, zeitzone, t, f }` (`t` texts, `f` numbers and dates via `Intl`).
- Server components: `sprache()` from `src/server/sprache.ts`. Client components: `useSprache()` (`src/components/sprache-kontext.tsx`), or props if the text should stay out of the client bundle.
- `src/content/<language>/`: `index.ts` (fixed import map of the MDX files), `geraete.ts` (titles, search words), `hilfe.ts` (titles, one-line summaries, search words, symptoms), `anleitungen/*.mdx`, `hilfe/*.mdx`. Images in `public/` apply to all languages.

## Steps

1. Add the locale to `LOCALES` in `src/i18n/locales.ts`.
2. Create `src/i18n/<l>.ts`: `export const <l>: Texte = { … }`. The compiler reports every missing key. `meta.intl` is the region for `Intl` (`en-GB`), `meta.og` the one for link previews (`en_GB`).
3. Register it in `WOERTERBUECHER` in `src/i18n/index.ts`.
4. Copy `src/content/de/` to `src/content/<l>/` and translate it. All file names stay the same; the import map in `index.ts` points to the new files.
5. Register it in `INHALTE` in `src/content/index.ts`.
6. Set `FOYER_LOCALE=<l>`. The time zone is a separate variable (`FOYER_TIMEZONE`, default `Europe/Berlin`) and does not change with the language.
7. Run `npm run check`.

## What is checked

- `src/i18n/paritaet.test.ts`: the same keys as `de` (recursively), the same MDX slugs and files, the same help metadata (symptoms, steps, search words) and the same entries in the search index, with and without Seerr. With `de` only, it checks the import map, the files in the directory and the structure against each other.
- `src/content/inhalte.test.ts`: the content contract per language ([content.md](content.md)). Words like `foyer.yaml` values (display name, libraries) stay plain text; they never come from the dictionary.

## What stays German on purpose

Messages for operations (logs, start-up errors, error texts of the JSON interfaces under `/api`), the alternative text of the static link-preview image (`src/app/opengraph-image.alt.txt`) and the rules of the search (`src/lib/suche.ts`: umlauts, filler words, synonyms). A language with its own spelling needs its own rules in `suche.ts`.
