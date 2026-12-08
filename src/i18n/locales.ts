/** Die Sprachen, die es gibt. Eine neue Sprache kommt hier, in `index.ts` und in `src/content/index.ts` dazu (docs/translations.md). */
export const LOCALES = ["de"] as const;
export type Locale = (typeof LOCALES)[number];
export const STANDARD_LOCALE: Locale = "de";
