/** Anzeigename, wenn foyer.yaml keinen `name` setzt. Client-sicher (keine Server-Importe). */
export const STANDARDNAME = "Foyer";

/** Name für Titel, Manifest und Link-Vorschau: der Standardname allein, sonst „<Name> Foyer“. */
export const produktname = (name: string) => (name === STANDARDNAME ? STANDARDNAME : `${name} ${STANDARDNAME}`);
