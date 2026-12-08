# Pages and navigation

Every page requires a valid session; when signed out, only `/login` exists (see [security-design.md](security-design.md) → Visibility per page). Design: [`DESIGN.md`](../DESIGN.md).

The page and section names in quotation marks are the German interface texts.

| Page | Visible | Contents |
| --- | --- | --- |
| Start (`/`) | Signed in | Carousel, "Deine Geräte" (your devices) with a transcoding hint, shortcuts into the sections, status. |
| Devices (`/geraete`) | Signed in | Tiles with brand logos, one MDX guide per device, with screenshots where they help: Samsung, LG, Android TV and Fire TV, Apple TV, iPhone and iPad, Android, PlayStation, computer and browser, Plezy, Infuse. Categories on the left with single-colour icons. |
| Library (`/bibliothek`) | Signed in | Per library: contents, defaults (resolution, language, subtitles), how new titles arrive. The libraries come from Plex, texts and quality from `foyer.yaml`. Also "So kommt Neues rein" (how new titles arrive; only with Seerr), and the person's own shares and counts. |
| Collections (`/sammlungen`) | Signed in | For each shared film or series library (never a hidden one), a poster grid of its collections by title (the first 36, the rest behind "Alle N zeigen", "show all N"), each linking into Plex. Empty collections are left out ("Hide collection" in Plex only hides it in the library view and is therefore not evaluated). A switch per library (`?bereich=<Plex ID>`). Groups by Kometa prefix are planned for after 0.1.0. |
| Help (`/hilfe`) | Signed in | Problem finder (area → symptom → checklist with images), explainer pages (Direct Play, Seerr status, account and invitation, privacy in Plex), a notice at the top when Kuma reports an outage. |
| Statistics (`/statistik`) | Signed in | The server without names: plays over time, weekday × hour, devices and platforms, Direct Play versus transcoding, most watched, growth, concurrent streams. |
| Settings (`/admin/einstellungen`) | Owner only (404 for everyone else; tab "Einstellungen" next to "Übersicht" of the admin view) | Name, accent colour, "Zuletzt hinzugefügt" mode, "Gerade läuft" (on or off, all streams), operator notes, libraries (order, visibility, texts), collections (hide, pin), read-only connections with the Foyer version and database schema, the effective configuration as YAML. One card per section with its own save and reset; see [configuration.md](configuration.md). |

Navigation: logo = Start · Devices · Library · Collections · Help · Statistics · Search (`Ctrl K`, `/`) · profile menu. On a phone: a tab bar at the bottom with Start, Devices, Library, Help, More (Collections, Statistics).

Status is on the start page and in the footer, not in the navigation.
