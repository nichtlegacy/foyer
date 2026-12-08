import type { HilfeText } from "../hilfe";

/** Titel, Kurzsatz, Suchwörter und Symptome der Hilfeseiten (Struktur: src/content/hilfe.ts, Text: hilfe/<slug>.mdx). Wortlaut: docs/content.md → Language. */
export const hilfe: Record<string, HilfeText> = {
  "film-ruckelt": {
    titel: "Film ruckelt oder lädt lange",
    kurz: "Wenn ein Film stockt, springt oder lange braucht, bis er startet",
    k: "ruckeln ruckelt ruckler stockt stottert hakt hängt buffering buffer buffert puffern lädt ewig lange langsam laggt lag 4k wartet dauert",
    symptom: {
      name: "Ruckelt oder lädt lange",
      ursache: "Der Server wandelt den Film um, weil die App auf eine niedrigere Qualität steht, oder deine Leitung schafft die Datenmenge nicht.",
      schritte: [
        "Qualität auf Maximum stellen. In der App unter Einstellungen bei Qualität die Stufe Maximum oder Original wählen, bei Bedarf über Alle anzeigen.",
        "Automatische Anpassung ausschalten. Qualität automatisch anpassen aus, sonst senkt die App die Qualität von selbst.",
        "Das Netz prüfen. Näher an den Router, per Kabel oder in einem anderen Netz testen.",
        "Einen anderen Titel probieren. Läuft ein zweiter Film glatt, liegt es am ersten Titel.",
      ],
    },
  },
  "bild-unscharf": {
    titel: "Bild ist unscharf",
    kurz: "Warum das Bild weich wirkt und was du dagegen tun kannst",
    k: "matschig verpixelt pixelig blockig weich schlecht auflösung qualität quality bildqualität schärfe 1080p hd",
  },
  "untertitel": {
    titel: "Untertitel fehlen oder sind verschoben",
    kurz: "Untertitel einschalten, automatisch wählen lassen und Verschiebung beheben",
    k: "subtitles subtitle subs sub untertitel deutsch pgs srt eingebrannt versatz zeitversatz asynchron einschalten fehlen",
    symptom: {
      name: "Untertitel fehlen",
      ursache: "Die Untertitel sind nicht eingeschaltet, es gibt keine in deiner Sprache, oder der Server muss sie ins Bild einbrennen.",
      schritte: [
        "Untertitel im Player wählen. Beim Abspielen auf das Untertitel-Symbol tippen und die Sprache auswählen.",
        "Automatik einstellen. Im Plex-Konto unter Audio & Subtitle Settings festlegen, wann Untertitel von selbst erscheinen.",
        "Eine andere Spur probieren. Textuntertitel laufen überall, bildbasierte muss der Server oft umwandeln.",
      ],
    },
  },
  "ton-probleme": {
    titel: "Ton fehlt, ist zu leise oder passt nicht zum Bild",
    kurz: "Kein Ton, leise Dialoge und Ton, der dem Bild hinterherläuft",
    k: "audio sound kein ton ohne ton stumm leise lauter lautstärke asynchron lippensynchron versetzt stereo dolby dts",
    symptom: {
      name: "Ton fehlt oder passt nicht",
      ursache: "Meist kann das Gerät oder der Browser das Tonformat nicht abspielen, dann wandelt der Server den Ton in Stereo um.",
      schritte: [
        "Tonspur wechseln. Beim Abspielen auf das Tonsymbol tippen und eine andere Spur wählen.",
        "Die Plex-App statt des Browsers nutzen. Die App für Windows und Mac spielt Dolby und DTS im Original.",
        "Neu starten. Titel pausieren oder neu starten, die App beenden und neu öffnen.",
        "Bluetooth und Anlage prüfen. Kopfhörer, Lautsprecher und Receiver können den Ton verzögern.",
      ],
    },
  },
  "sprache-tonspur": {
    titel: "Falsche Sprache oder Tonspur wechseln",
    kurz: "Wie du die Sprache wechselst und warum ein Titel nur auf Englisch läuft",
    k: "deutsch englisch falsche sprache sprache wechseln synchro original ov audio spur synchronisation",
    extraK: "anime",
    symptom: {
      name: "Falsche Sprache",
      ursache: "Es gab noch keine deutsche Fassung, oder die Standardsprache in deinem Plex-Konto ist anders eingestellt.",
      schritte: [
        "Tonspur wechseln. Beim Abspielen auf das Tonsymbol tippen und die gewünschte Sprache wählen.",
        "Standardsprache einstellen. Im Plex-Konto unter Audio & Subtitle Settings die bevorzugte Sprache festlegen.",
        "Untertitel einschalten. Fehlt Deutsch noch, helfen deutsche Untertitel zum Original.",
      ],
    },
  },
  "direct-play": {
    titel: "Direct Play und Umwandeln",
    kurz: "Warum ein Film mal im Original läuft und mal vom Server umgewandelt wird",
    k: "transcode transcoding transcoder transkodieren umwandeln direct play directplay direct stream original qualität quality",
  },
  "seerr-wuenschen": {
    titel: "Filme und Serien in Seerr wünschen",
    kurz: "Wie du einen Titel wünschst, der noch nicht auf dem Server liegt",
    k: "seerr overseerr jellyseerr request anfragen anfrage senden wunsch wünschen bestellen hinzufügen film serie",
  },
  "wunsch-kommt-nicht-an": {
    titel: "Wunsch kommt nicht an",
    kurz: "Warum ein gewünschter Titel noch nicht in Plex erscheint",
    k: "wunsch fehlt film fehlt serie fehlt dauert lange nicht da nicht verfügbar noch nicht erschienen seerr request wo bleibt",
    symptom: {
      name: "Wunsch kommt nicht an",
      ursache: "Meist ist der Film noch nicht digital oder auf Blu-ray erschienen, oder es gibt noch keine passende Fassung.",
      schritte: [
        "Den Stand in Seerr ansehen. Dort steht, ob der Wunsch angenommen ist und was gerade passiert.",
        "Auf die Veröffentlichung warten. Filme kommen erst, wenn es eine digitale oder Blu-ray-Veröffentlichung gibt.",
        "Die Bibliothek neu laden. Liegt der Titel laut Seerr bereit, in der App die Bibliothek aktualisieren.",
      ],
    },
  },
  "wunsch-status": {
    titel: "Status eines Wunsches verstehen",
    kurz: "Was Ausstehend, Verarbeiten, Teilweise verfügbar und Verfügbar in Seerr heißen",
    k: "seerr status pending processing available partially declined angenommen abgelehnt ausstehend verarbeiten verfügbar anfragen stand",
  },
  "film-startet-nicht": {
    titel: "Film startet nicht oder sehr langsam",
    kurz: "Warum manche Titel länger zum Start brauchen und was du dann tun kannst",
    k: "streaming startet nicht lädt ewig langsam hängt ladekreis wartet dauert",
    extraK: "experimentell",
    symptom: {
      name: "Startet nicht",
      ursache: "Manche Titel brauchen beim Start länger, oder die Verbindung zum Server hängt.",
      schritte: [
        "Etwas warten. Den Ladekreis eine Weile laufen lassen, der erste Start dauert am längsten.",
        "Noch einmal starten. Abbrechen und neu starten, dann startet der Titel oft schneller.",
        "Einen anderen Titel probieren. Startet der sofort, liegt es am ersten Titel.",
        "Das Gerät neu starten. Die App beenden und neu öffnen, einen Fernseher kurz vom Strom trennen.",
      ],
    },
  },
  "welche-bibliothek": {
    titel: "Welche Bibliothek wofür",
    kurz: "Was in den Bibliotheken liegt, die du siehst",
    k: "bibliotheken freigabe unterschied",
  },
  "einladung-annehmen": {
    titel: "Einladung annehmen",
    kurz: "Die Einladung zum Server annehmen und in Plex prüfen",
    k: "einladung einladen einladungslink einladungscode onboarding registrieren registrierung anmelden login plex konto account erstellen zugang",
  },
  "server-fehlt-in-app": {
    titel: "Der Server fehlt in der App",
    kurz: "Wenn du dich angemeldet hast, aber der Server nicht erscheint",
    k: "server nicht gefunden keine bibliotheken leer fehlt einladung konto falsches konto",
    symptom: {
      name: "Server fehlt in der App",
      ursache: "Meist ist die App mit einem anderen Plex-Konto angemeldet, oder die Einladung ist noch nicht angenommen.",
      schritte: [
        "Das Konto prüfen. In der App muss dasselbe Plex-Konto angemeldet sein wie bei der Einladung.",
        "Die Einladung annehmen. In Plex Web unter Manage Library Access nachsehen.",
        "Neu anmelden. App beenden, wieder öffnen oder ab- und anmelden.",
        "Auf eine Störung achten. Ist der Server gestört, erscheint er oft nicht oder mit einem Warnzeichen.",
      ],
    },
  },
  "bibliotheken-fehlen": {
    titel: "Bibliotheken fehlen oder sind nicht angepinnt",
    kurz: "Warum du nicht alle Bibliotheken siehst und wie du sie anpinnst",
    k: "anpinnen pin pinnen startseite fehlt nicht freigegeben freigabe",
  },
  "plex-konto-abo": {
    titel: "Plex-Konto und Abo",
    kurz: "Was du von Plex brauchst und wann du nichts bezahlen musst",
    k: "konto account offline plex pass remote watch pass kosten bezahlen abo premium aktivierungsgebühr",
  },
  "privatsphaere": {
    titel: "Privatsphäre: Wer sieht, was ich schaue",
    kurz: "Plex zeigt Freunden deine Aktivität, das stellst du ab",
    k: "datenschutz aktivität freunde privat discover together watch history sichtbar",
  },
  "welche-app": {
    titel: "Welche App für welches Gerät",
    kurz: "Die richtige App und die passende Anleitung für dein Gerät",
    k: "gerät fernseher handy tablet samsung lg apple tv fire tv firestick android tv iphone ipad playstation ps5 browser pc app installieren",
  },
  "tv-ladekreis": {
    titel: "Fernseher zeigt nur einen Ladekreis",
    kurz: "Wenn die App am Fernseher beim Start hängt",
    k: "tv fernseher dreht sich hängt weißer schirm schwarzer bildschirm endlos laden lädt ewig app startet nicht samsung lg fire tv",
    symptom: {
      name: "TV zeigt Ladekreis",
      ursache: "Meist ist die Verbindung zum Server unterbrochen, oder die App am Fernseher hängt.",
      schritte: [
        "App neu starten. Die Plex-App ganz beenden, nicht nur das Fenster, und neu öffnen.",
        "Fernseher vom Strom trennen. Etwa eine Minute ohne Strom lassen, dann neu starten.",
        "Das Netz prüfen. Läuft eine andere App, ist die Leitung in Ordnung.",
        "App aktualisieren. Im App-Store des Fernsehers nach einem Update für Plex suchen.",
      ],
    },
  },
  "4k-hdr": {
    titel: "4K, HDR und Dolby Vision",
    kurz: "Was du für 4K brauchst und warum das Bild flau wirken kann",
    k: "uhd hdr10 dolby vision 4k flau blass farben",
    extraK: "filme remux",
  },
  "surround-ton": {
    titel: "Surround-Ton über die Anlage",
    kurz: "Wie Dolby und DTS bei der Anlage ankommen",
    k: "5.1 7.1 atmos dolby digital dts earc arc receiver soundbar durchleiten passthrough",
  },
  "plex-nicht-erreichbar": {
    titel: "Plex ist nicht erreichbar",
    kurz: "Wenn die App den Server nicht findet oder alles leer bleibt",
    k: "störung offline down geht nicht server nicht erreichbar verbindung fehler status kuma",
  },
  "seerr-laedt-nicht": {
    titel: "Seerr lädt nicht",
    kurz: "Wenn die Seite für Wünsche nicht öffnet oder einen Fehler zeigt",
    k: "seerr störung fehler seite leer wünsche anmelden error offline",
  },
};
