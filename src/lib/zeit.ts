/** Ganze Minuten seit einem ISO-Zeitpunkt, für „geprüft vor … Min.“ (serverseitig berechnet). */
export const minutenSeit = (iso?: string) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)) : 0);
