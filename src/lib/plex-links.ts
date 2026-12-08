import "server-only";
import { instanz } from "@/server/instanz";

/**
 * Plex Web aus `plexWebUrl` (foyer.yaml). Der Standard app.plex.tv bekommt `/desktop/`, damit die Links auf Titel funktionieren;
 * jede andere Adresse (z. B. `https://plex.example.com/web/index.html`) gilt, wie sie steht. Ohne Token.
 */
export function plexWeb(): string {
  const u = new URL(instanz().plexWebUrl);
  if (u.hostname === "app.plex.tv" && u.pathname === "/") u.pathname = "/desktop/";
  u.hash = "";
  return u.toString();
}

/** Direkt zum Titel: Plex Web öffnet die Detailseite auf dem Server (ohne Token) */
export const plexTitel = (serverId: string, ratingKey: string) => `${plexWeb()}#!/server/${serverId}/details?key=${encodeURIComponent(`/library/metadata/${ratingKey}`)}`;

/** Direkt zur Bibliothek (Sektion), wie Plex Web sie in der Seitenleiste verlinkt */
export const plexBibliothek = (serverId: string, id: number) => `${plexWeb()}#!/media/${serverId}/com.plexapp.plugins.library?source=${id}`;

/** Direkt zur Sammlung (Collection), wie Plex Web sie selbst verlinkt */
export const plexSammlung = (serverId: string, ratingKey: string) => `${plexWeb()}#!/server/${serverId}/details?key=${encodeURIComponent(`/library/collections/${ratingKey}`)}`;
