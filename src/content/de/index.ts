import type { Inhalte } from "..";
import { geraete } from "./geraete";
import { hilfe } from "./hilfe";

/**
 * Deutsche Inhalte. Die MDX-Dateien stehen in fester Import-Map (statische Importe, damit der Build sie übersetzt, nie ein Pfad aus
 * einer Eingabe). Eine Datei mehr oder weniger heißt: Eintrag hier ändern (src/content/inhalte.test.ts prüft die Map gegen das Verzeichnis).
 */
export const de: Inhalte = {
  geraete,
  hilfe,
  anleitungen: {
    "android": () => import("./anleitungen/android.mdx"),
    "android-tv": () => import("./anleitungen/android-tv.mdx"),
    "apple-tv": () => import("./anleitungen/apple-tv.mdx"),
    "infuse": () => import("./anleitungen/infuse.mdx"),
    "iphone-ipad": () => import("./anleitungen/iphone-ipad.mdx"),
    "lg": () => import("./anleitungen/lg.mdx"),
    "playstation": () => import("./anleitungen/playstation.mdx"),
    "plezy": () => import("./anleitungen/plezy.mdx"),
    "privatsphaere": () => import("./anleitungen/privatsphaere.mdx"),
    "rechner": () => import("./anleitungen/rechner.mdx"),
    "samsung": () => import("./anleitungen/samsung.mdx"),
  },
  hilfeSeiten: {
    "4k-hdr": () => import("./hilfe/4k-hdr.mdx"),
    "bibliotheken-fehlen": () => import("./hilfe/bibliotheken-fehlen.mdx"),
    "bild-unscharf": () => import("./hilfe/bild-unscharf.mdx"),
    "direct-play": () => import("./hilfe/direct-play.mdx"),
    "einladung-annehmen": () => import("./hilfe/einladung-annehmen.mdx"),
    "film-ruckelt": () => import("./hilfe/film-ruckelt.mdx"),
    "film-startet-nicht": () => import("./hilfe/film-startet-nicht.mdx"),
    "plex-konto-abo": () => import("./hilfe/plex-konto-abo.mdx"),
    "plex-nicht-erreichbar": () => import("./hilfe/plex-nicht-erreichbar.mdx"),
    "privatsphaere": () => import("./hilfe/privatsphaere.mdx"),
    "seerr-laedt-nicht": () => import("./hilfe/seerr-laedt-nicht.mdx"),
    "seerr-wuenschen": () => import("./hilfe/seerr-wuenschen.mdx"),
    "server-fehlt-in-app": () => import("./hilfe/server-fehlt-in-app.mdx"),
    "sprache-tonspur": () => import("./hilfe/sprache-tonspur.mdx"),
    "surround-ton": () => import("./hilfe/surround-ton.mdx"),
    "ton-probleme": () => import("./hilfe/ton-probleme.mdx"),
    "tv-ladekreis": () => import("./hilfe/tv-ladekreis.mdx"),
    "untertitel": () => import("./hilfe/untertitel.mdx"),
    "welche-app": () => import("./hilfe/welche-app.mdx"),
    "welche-bibliothek": () => import("./hilfe/welche-bibliothek.mdx"),
    "wunsch-kommt-nicht-an": () => import("./hilfe/wunsch-kommt-nicht-an.mdx"),
    "wunsch-status": () => import("./hilfe/wunsch-status.mdx"),
  },
};
