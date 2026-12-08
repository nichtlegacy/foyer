/**
 * Zeichen des Guides: aufgeschlagenes Buch mit Play auf der rechten Seite (wie src/app/icon.svg), in `currentColor`.
 * Steht in `.brand .mark` (Kopf- und Fußzeile, Onboarding).
 */
export function Markenzeichen() {
  return (
    <svg viewBox="11 11 42 42" aria-hidden="true">
      <path d="M32 19c-5-4-12-5-19-4v31c7-1 14 0 19 4 5-4 12-5 19-4V15c-7-1-14 0-19 4z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <path d="M32 19v31" stroke="currentColor" strokeWidth="4" />
      <path d="M38 27v12l9-6z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
