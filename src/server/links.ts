import "server-only";
import { dienste, umgebung } from "./dienste";
import { fixtureMode } from "./config";
import { instanz } from "./instanz";

export const seerrLink = (): string | undefined => (dienste().seerr ? instanz().seerr.url : undefined);
export const statusLink = (): string | undefined => (dienste().kuma ? instanz().kuma.statusseite : undefined);

/** Einmal beim Serverstart aufrufen. Die internen Quellen bleiben für ihre Funktionen eingerichtet. */
export function warneFehlendeLinks(): void {
  if (fixtureMode()) return;
  const env = umgebung();
  const i = instanz();
  if (env?.SEERR_URL && !i.seerr.url) console.warn("[foyer.yaml] seerr.url is missing: Seerr is shown without a link");
  if (env?.KUMA_URL && !i.kuma.statusseite) console.warn("[foyer.yaml] kuma.statusseite is missing: status is shown without a link");
}
