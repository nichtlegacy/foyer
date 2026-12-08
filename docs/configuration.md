# Configuration

Foyer has three places for settings:

- **Environment** (`.env`): credentials, internal addresses, the public address and technical options.
- **`foyer.yaml`**: everything guests see — server name, links, library descriptions, status monitors. The file is optional; without it every default applies.
- **The settings page** (`/admin/einstellungen`, server owner only): the display options of `foyer.yaml` that change often, saved in the data volume. See [Settings in the web interface](#settings-in-the-web-interface).

Error messages and logs name only variable names and YAML paths, never values. The templates [`.env.example`](../.env.example) and [`foyer.example.yaml`](../foyer.example.yaml) are the starting points; their comments are in English.

The environment and `foyer.yaml` are read once when the process starts. Restart the container after changing either. Settings saved in the web interface take effect without a restart.

**URLs must not contain a user name or password.** An address like `https://user:pass@host` is rejected as invalid, in the environment and in `foyer.yaml`. Credentials have their own variables (`PLEX_TOKEN`, `TAUTULLI_KEY`, `SEERR_KEY`), and a URL with a password would end up in logs and error messages.

## Environment variables

Empty values count as unset. In production Foyer checks the environment, `foyer.yaml` and the database file when it starts. If a required variable is missing or invalid, it logs `[config] Missing or invalid environment variables: <names>` and **exits with a non-zero code** instead of running with broken pages (see [install.md](install.md#docker-compose) for where to read it). In development (`next dev`) the same messages are logged and Foyer keeps running.

### Required

| Variable | Description | Example |
|---|---|---|
| `PLEX_URL` | Address of your Plex server, `http(s)`. Must be reachable from the Foyer container. | `http://plex:32400` |
| `PLEX_TOKEN` | Token of the Plex server owner. Sent only to Plex, in a header. | |
| `TAUTULLI_URL` | Address of Tautulli, `http(s)`. | `http://tautulli:8181` |
| `TAUTULLI_KEY` | Tautulli API key (Settings → Web Interface). Sent only to Tautulli. | |
| `FOYER_SESSION_SECRET` | Secret that signs sessions, at least 32 characters. Changing it signs everyone out. | `openssl rand -base64 48` |
| `FOYER_PUBLIC_URL` | The address guests use, as an origin without path, query or credentials. In production it must be `https://`; plain `http://` is accepted only for `localhost`, `127.0.0.1` and `[::1]`, or for any host with `FOYER_ALLOW_HTTP=true`. It must be reachable from your guests' browsers: after sign-in, plex.tv redirects them back to it. A trailing slash is removed. | `https://foyer.example.com` |

### Optional services

Each pair is all or nothing: setting only one of the two is an error that names the missing one. Without a pair, everything that depends on the service disappears from the interface.

| Variable | Description |
|---|---|
| `SEERR_URL`, `SEERR_KEY` | Seerr address and API key. Enables recently requested titles on the start page, the request steps and the help articles about requests. Foyer only reads from Seerr. These are internal addresses for Foyer; guests get a link only if you set `seerr.url` in `foyer.yaml` (see below). |
| `KUMA_URL`, `KUMA_SLUG` | Uptime Kuma address and the slug of a **public status page** (`<KUMA_URL>/status/<KUMA_SLUG>`). There is no default slug. Active only together with `kuma.dienste` in `foyer.yaml`. Guests get a link to the status page only if you set `kuma.statusseite`. |

### Behaviour

| Variable | Default | Description |
|---|---|---|
| `PLEX_MACHINE_ID` | read from the server | Machine identifier of the Plex server, used to check shares and build "Watch in Plex" links. Foyer reads it from `/identity` on first use, so set it only if that request is blocked. |
| `FOYER_LOCALE` | `de` | Interface language. Today only `de` exists; any other value is an error that names the variable. See [translations.md](translations.md). |
| `FOYER_ALLOW_HTTP` | `false` | `true` allows a plain `http://` `FOYER_PUBLIC_URL` on any host in production, for a Foyer that runs only in a trusted LAN without HTTPS. **Session cookies then have no `Secure` flag** (browsers would drop them over HTTP) and travel unencrypted: anyone who can read the network traffic can take over a session. Foyer logs a `[security]` warning at every start. Do not use it on a Foyer that is reachable from the internet. Behind an `https://` address it has no effect (the cookie stays `Secure`). Only `true` and `false` are valid. See [install.md](install.md#plain-http-on-a-trusted-network). |
| `FOYER_TRUSTED_PROXIES` | `1` | Number of reverse proxies between the visitor and Foyer. It decides which entry of `X-Forwarded-For` counts as the visitor's IP for the rate limits: the n-th entry **from the right** (`1` is the last entry, the one your own proxy appended; `2` if a CDN or a second proxy sits in front of it and passes on the visitor's address). A whole number, `0` or more. `0` ignores the header; the limits then cannot tell visitors apart, so use it only when nothing sets the header. Must match your setup, see [reverse-proxy.md](reverse-proxy.md#client-ip-and-rate-limits). |
| `FOYER_SETTINGS_UI` | `true` | `false` locks the settings page of the owner: it is shown read-only, and saving and resetting are refused. Settings that were already saved keep applying; this only blocks writing. Only `true` (or empty) allows writing, any other value locks it. See [Settings in the web interface](#settings-in-the-web-interface). |
| `FOYER_TIMEZONE` | `Europe/Berlin` | IANA time zone for times, weekdays and day boundaries in statistics and the admin view. Independent of the language. The process variable `TZ` does not apply to it. |
| `FOYER_CONFIG` | `./foyer.yaml`; in the image `/app/config/foyer.yaml` | Path to `foyer.yaml`. If the file does not exist, defaults apply. |
| `FOYER_DB_PATH` | `./data/guide.db`; in the image `/app/data/guide.db` | SQLite file for onboarding progress, chosen devices, the "sign out everywhere" time and the settings saved in the web interface. The directory is created if missing. With `FOYER_DATA=fixtures` and no path set, the default is `./data/guide-fixtures.db`, so settings saved with test data never reach a real instance. It must be readable and writable: if it is not, Foyer exits at start in production (`[sqlite] …`), because it could not check whether a session was signed out everywhere. The file is versioned (`PRAGMA user_version`) and migrated automatically on start, after a copy `<file>.schema-<old>.bak` next to it (no copy, no migration); see [install.md](install.md#upgrading). |
| `FOYER_CACHE_DIR` | a `foyer-cache` folder in the system temp directory; in the image `/app/cache` | Directory of the image cache. Use a volume to keep it across restarts. |
| `FOYER_CACHE_MAX_MB` | `1024` | Size limit of the image cache in MB. Above it, the oldest files are deleted until about 80 % is used. |

### Development only

| Variable | Description |
|---|---|
| `FOYER_DATA` | `fixtures` replaces all sources with generated test data and makes every visitor an admin. Ignored in production (`NODE_ENV=production`, so also in the image), with a warning at start. |
| `FOYER_DEV_ORIGINS` | Comma-separated LAN addresses from which `next dev` may be opened, for example to test Plex sign-in from a phone. |

### Set by the image

The Dockerfile sets `PORT=3000`, `HOSTNAME=0.0.0.0`, `FOYER_DB_PATH`, `FOYER_CACHE_DIR` and `FOYER_CONFIG`. Leave them unless you change the volume mounts.

## foyer.yaml

All keys are optional. Most display options can also be changed on the settings page, and what is saved there overrides this file section by section (see [Settings in the web interface](#settings-in-the-web-interface)). The file may be at most 256 KiB. Unknown keys, wrong types and duplicate keys are errors (a typo does not silently do nothing): Foyer logs `[config] foyer.yaml invalid: <paths>` listing the affected paths, for example `bibliotheken.0.bis`.

Texts are rendered as plain text, never as HTML or Markdown, and must not be empty. URLs must be `http` or `https`.

```yaml
name: Example Plex
plexWebUrl: https://plex.example.com/web/index.html

seerr:
  url: https://requests.example.com
  ordner:
    /data/movies: Movies
    /data/series: Series
  standard:
    filme: Movies
    serien: Series

kuma:
  statusseite: https://status.example.com
  dienste:
    - { id: 1, name: Plex, beschreibung: Films and series, url: https://plex.example.com, zeichen: plex }

bibliotheken:
  - name: Movies
    kurz: Everything you ask for
    bis: 1080
    standard: true
  - name: Movies 4K
    kurz: Selected films in 4K
    bis: 2160
    qualitaet: 2160p, some remux
    merkmale: [4k]
  - name: Series
    standard: true
  - name: Clips
    ausblenden: true

zuletzt:
  modus: bibliotheken            # or: gemischt

live:
  anzeigen: true                 # false: no "Now playing" at all
  alleStreams: false

akzent: "#3a86ff"

hinweise:
  wuensche: |
    Please request only titles that exist in good quality.

    At most five open requests per person.

sammlungen:
  ausblenden: [1080p Movies, 4K Movies]
  oben: [Staff Picks]
```

### Top level

| Key | Default | Description |
|---|---|---|
| `name` | `Foyer` | Display name of your server (Plex does not provide one). Max 60 characters. Shown in the header, in `<title>`, in the web app manifest and in link previews. If set, titles read "`<name>` Foyer". The static link-preview image only says "Foyer". |
| `plexWebUrl` | `https://app.plex.tv` | Plex Web address used for all "Watch in Plex" links. For your own server use the full address, for example `https://plex.example.com/web/index.html`. |
| `akzent` | Plex yellow | Accent colour as `#rrggbb` (exactly six hex digits, nothing else is accepted; see [`akzent`](#akzent)). |

### `seerr`

Effective only when `SEERR_URL` and `SEERR_KEY` are set.

| Key | Default | Description |
|---|---|---|
| `seerr.url` | none | The address guests open to reach Seerr (your public one). Foyer builds all Seerr links from it: the account menu, the request steps, the links on requested titles. **Without it no Seerr link is shown**, there is no fallback to `SEERR_URL`, and Foyer logs a warning at start. |
| `seerr.ordner` | none | Map from a **Seerr target folder** to the **title of a Plex library**, written exactly as in Plex. Requests whose folder is not listed are not shown, and there is no fallback. |
| `seerr.standard.filme`, `seerr.standard.serien` | none | Plex library title for requests that have no target folder (Seerr then uses its own default), one per kind. Without an entry such a request is not shown. |

A request is shown only if it maps to a library the viewer can see (shared with them, not hidden), the viewer's content filter allows the title, and it is not a declined request or a 4K one.

> **Set `seerr.url` to your public address** if guests should reach Seerr. `SEERR_URL` is usually an internal address such as `http://seerr:5055`; it is only used by Foyer itself and never shown.

### `kuma`

Effective only when `KUMA_URL` and `KUMA_SLUG` are set **and** `kuma.dienste` has at least one entry. Otherwise the status card, the status section and the status items in the footer are hidden. Foyer logs a hint when Kuma is configured without services.

| Key | Default | Description |
|---|---|---|
| `kuma.statusseite` | none | The address guests open for the status page (your public one). **Without it no status link is shown**, there is no fallback to `KUMA_URL`, and Foyer logs a warning at start. The status card itself does not depend on it. |
| `kuma.dienste[]` | none (required for Kuma) | The monitors to show. There is no automatic discovery. |
| `…id` | required | Monitor ID in Uptime Kuma (number or short text, unique). |
| `…name` | required | Display name, max 60 characters. |
| `…beschreibung` | none | One line below the name, max 120 characters. |
| `…url` | none | Link for this service. |
| `…zeichen` | none | Logo: `plex`, `seerr` or `tautulli`. Without it (or with another value) a neutral icon is shown. Lowercase letters, digits and hyphens only. |

> **Set `kuma.statusseite` to your public address** if guests should open the status page. `KUMA_URL` is often an internal address and is never shown.

A monitor without a measurement shows as "unknown", never as "up".

### `bibliotheken`

The libraries themselves come from Plex (title, kind). This list adds guest-facing information to them. **Entries are matched by the Plex library title, written exactly like in Plex** (a case-sensitive match on the full title); names must be unique.

- A Plex library without an entry gets the defaults: shown in the start-page carousel and in "Recently added" if it holds films or series, not a default library, no characteristics, not hidden.
- An entry without a matching Plex library is ignored; Foyer logs once that the entry at position N has no match (never the value).
- The order of the entries is the order on the website. Libraries not listed follow in Plex order.
- Visibility is still decided by the Plex shares: a library not shared with a guest never shows, whatever is configured here.

> **A hidden library that is renamed in Plex is visible again.** Matching is by title, so after a rename the entry (`ausblenden: true`) no longer matches and the library falls back to the defaults. Update the title in `foyer.yaml` when you rename a library in Plex.

| Key | Default | Description |
|---|---|---|
| `name` | required | Plex title of the library. Max 100 characters. |
| `kurz` | none | One-line description. Max 200 characters. Used on the library page and in onboarding. |
| `text` | none | Longer description. Max 2000 characters. |
| `bis` | none | Highest resolution: `1080` or `2160`. Shown as "up to 1080p" when `qualitaet` is not set. |
| `qualitaet` | none | Free-text quality note that replaces `bis` in the display, for example `2160p, some remux`. Max 100 characters. |
| `standard` | `false` | The library every guest gets by default. Used for the "default libraries" passages in help texts. This is information only; shares are managed in Plex. |
| `karussell` | films and series: yes | Whether recently added titles of this library appear in the start-page carousel. Set `false` to leave it out. Independent of `zuletzt`. |
| `zuletzt` | films and series: yes, music: never | Whether this library is part of "Recently added" on the start page (see [`zuletzt`](#zuletzt)). Independent of `karussell`. |
| `merkmale` | `[]` | Characteristics: `4k`, `anime`, `experimentell`. They switch on matching help passages and search keywords: `4k` for 4K playback hints, `anime` marks the library that counts as anime in statistics, `experimentell` marks libraries whose titles load only on playback (slower start). |
| `ausblenden` | `false` | Hide the library everywhere on the website, including image delivery. The admin view still lists it. |

### `zuletzt`

Controls the "Recently added" section on the start page. It only draws from libraries that are shared with the viewer, not hidden (`ausblenden`) and not switched off with `zuletzt: false` on the library entry; music libraries never appear. Content filters of the viewer apply per library as everywhere else.

| Key | Default | Description |
|---|---|---|
| `zuletzt.modus` | `bibliotheken` | `bibliotheken`: one row per library, headed with the Plex title of the library, in the order of the library list (rows without titles are left out). `gemischt`: one row "Movies" and one row "Series" over all selected libraries, strictly by date, newest first. |

In `gemischt` mode a title that exists in several libraries (for example in "Movies" and "Movies 4K") is shown once, using its Plex GUID (for series, the GUID of the show); the newest entry wins and links to its library. Titles without a GUID are never merged. Each row shows up to 20 titles from the last 90 days.

### `akzent`

Replaces the Plex yellow (`--accent`) in buttons, active states, progress and bars. Only the validated hex value reaches the page: the root layout sets `--accent` and a text colour on `<html>` as custom properties (never free CSS text), and `globals.css` derives hover and highlighted-text tones from it with `color-mix()`. Text on accent surfaces (`--on-accent`) is dark or white, whichever has the higher contrast (WCAG relative luminance). Status colours (running, disrupted, warning), the media-kind colours for films and anime, the favicon and the link-preview image keep their colours. Pick a colour that is light enough to read on the dark background, because highlighted text uses a slightly lightened tone of it. The sign-in page uses the accent too.

### `hinweise`

Short notes from you at fixed places, drawn with the note building block (info icon on a surface card). They are shown to signed-in people only, never on the sign-in page. Each value is plain text of 1 to 1000 characters, rendered as text (no HTML, no Markdown, no links); a blank line starts a new paragraph. Any other key is an error.

| Key | Where it appears |
|---|---|
| `hinweise.start` | Start page, above "Now playing". |
| `hinweise.bibliothek` | Page "Bibliothek", between the introduction and the request chain. |
| `hinweise.wuensche` | Directly below the request chain ("How new titles arrive"), on "Bibliothek" and in the onboarding step "Wünsche". Needs Seerr, as the chain does. |
| `hinweise.hilfe` | Help page, below the heading. |

Use it for your own rules, for example limits on requests.

### `sammlungen`

| Key | Default | Description |
|---|---|---|
| `sammlungen.ausblenden` | `[]` | Collection titles (exact, case ignored, up to 500 entries) that appear nowhere: not on "Sammlungen", not in the onboarding step, and the poster of such a collection is not delivered by the image proxy. Applies to every library and everyone. Meant for technical collections, for example those that Kometa creates ("1080p Movies"). |
| `sammlungen.oben` | `[]` | Collection titles (same matching, up to 100 entries) that come first on "Sammlungen" and in the onboarding step, in this order. A collection listed in both `oben` and `ausblenden` stays hidden. |

> **A hidden or pinned collection that is renamed in Plex is visible (or unpinned) again.** Collections are matched by title, so after a rename the entry no longer matches. The settings page tells you how many saved titles Plex does not know and keeps them.

### `live`

| Key | Default | Description |
|---|---|---|
| `live.anzeigen` | `true` | Shows "Now playing" (the running streams) on the start page. With `false` it is off for everyone, on the server side: no card and no placeholder on the start page, `/api/live` returns no streams, Foyer does not ask Tautulli for running streams on behalf of this card (the figures block of the start page still shows how many streams are running, as a number only), and the image proxy releases nothing for running titles (`live.alleStreams` has no effect then; the normal image check stays as it is). An already open start page drops its streams at the next reload of the card (every 30 seconds, or when the tab becomes visible again). The admin view (`/admin`, running streams) is not affected. |
| `live.alleStreams` | `false` | Only with `live.anzeigen: true`. "Now playing" shows only titles the viewer may see anyway. With `true`, every signed-in person sees every running stream, including titles from libraries not shared with them. Neither the person nor the device name is ever shown to guests. **Libraries hidden with `ausblenden` win:** their streams and images never appear, not even with `true`. While any library is hidden (also one that is only listed in the configuration and that Plex does not report yet), only streams and images from a library Foyer knows and does not hide are released: a stream whose library Tautulli does not report, or reports with an ID Foyer does not know, is dropped (it could belong to the hidden one, for example after the library was created again in Plex), and the image proxy applies the same check to the library Plex reports for the title. While any library is hidden, this also uses a library list from Plex that is at most 30 seconds old instead of the usual cached one (up to 1 hour), so a library renamed in Plex to a hidden name disappears within that time. Because of these checks, "Now playing" stays empty while Plex cannot be reached (with a hidden library: as soon as the list is older than 30 seconds). It also stays empty while Tautulli does not answer, with or without this key: the display and its image release never use a stream list older than 30 seconds, so a stream that ended during an outage does not linger. With this key set to `true` and a hidden library, posters and backgrounds on the whole site need that current library list too and are missing while Plex does not answer. |

## Settings in the web interface

The server owner can change the display options on the page `/admin/einstellungen` (menu "Verwaltung"). Other people get a 404. The page is split into cards:

| Card | What can be set |
|---|---|
| Allgemein | `name` and `akzent` |
| Zuletzt hinzugefügt | `zuletzt.modus` |
| Gerade läuft | `live.anzeigen` and `live.alleStreams` (the second switch is locked while the first is off; with it on, the card says that every signed-in person then also sees titles from libraries not shared with them) |
| Hinweise | the four `hinweise` texts |
| Bibliotheken | the whole `bibliotheken` list: order, hidden, carousel, "Recently added", default, texts, quality, characteristics |
| Sammlungen | `sammlungen.ausblenden` and `sammlungen.oben` |
| Anbindung | read-only overview of the connections |
| Sichern | the effective configuration as YAML, to copy or download |

Each card that saves (all except "Anbindung" and "Sichern") has its own "Speichern" and "Zurücksetzen" buttons, and unsaved changes stay per card. **What stays in `foyer.yaml` and the environment:** all credentials and addresses, `plexWebUrl`, `seerr.*` and `kuma.*`. The "Anbindung" card only shows them.

**Precedence.** `foyer.yaml` is the base. A section saved in the web interface *replaces* that section of `foyer.yaml`; for `allgemein` this works per field (`name` and `akzent` separately). The sections are `allgemein`, `zuletzt`, `live`, `hinweise`, `bibliotheken` and `sammlungen`. "Zurücksetzen" deletes the saved section and `foyer.yaml` applies again. **While a section is overridden, later changes to that section in `foyer.yaml` have no effect.** Foyer logs `[settings] Sections saved in the web interface override foyer.yaml: <section names>` at every start, so a forgotten override does not stay hidden. The "Sichern" card shows the effective result, so you can paste it back into `foyer.yaml` and reset the sections.

**Saving needs the right address.** The write path accepts requests only from the origin of `FOYER_PUBLIC_URL` ([security-design.md](security-design.md#settings-write-path)). If the owner opens Foyer through another address (for example the LAN IP), the page says so above the cards, links to the right address and locks the cards instead of failing on every save.

**Where it is stored.** In the SQLite database (`FOYER_DB_PATH`, the `foyer-data` volume), table `einstellungen`, one row per section. Back it up with the rest of the volume ([install.md](install.md#volumes)). Each value is at most 64 KiB, and a saved section is checked with the same rules as `foyer.yaml` (including the merged result, for example unique library names).

**What is not saved.** A card whose content says the same as `foyer.yaml` stores nothing: saving it resets the section instead, and "Allgemein" stores only the field that differs. The "Bibliotheken" card is locked while Plex does not deliver a current library list (at most 30 seconds old), also when an older list is still shown, so that no empty or outdated list is saved. The server refuses such a save as well, for example from a tab that was opened before the outage; resetting the section still works, because it is the way out of a damaged list.

**When changes apply.** Every new request to the server uses the new state right after saving, without a restart. A page that someone else already has open shows it after their next navigation or reload.

**`FOYER_SETTINGS_UI=false`** turns the page read-only (saving and resetting are refused). Saved settings keep applying: Foyer never ignores them, because that would make hidden libraries or collections visible again.

**If a saved section is damaged** (invalid after an update, edited in the database by hand), Foyer fails closed: for `bibliotheken` all libraries count as hidden, for `sammlungen` all collections do, until you reset the section on the settings page. A damaged `live` section turns "Now playing" off (`anzeigen: false`, `alleStreams: false`), whatever `foyer.yaml` says, until you reset it. A damaged `allgemein`, `zuletzt` or `hinweise` section falls back to `foyer.yaml`. Foyer logs `[settings] Stored section "<name>" is invalid …` once, with the section name only. If the database itself cannot be read, requests fail instead of showing something hidden.

> **A hidden library is still shared in Plex.** `ausblenden` only controls what Foyer shows; access is decided by the shares in Plex ([security-design.md](security-design.md#settings-write-path)).

## Optional services

Quick reference of what each optional service switches on:

| Service | Needs | Appears | Disappears without it |
|---|---|---|---|
| Seerr | `SEERR_URL`, `SEERR_KEY`; for links `seerr.url`; for the request list `seerr.ordner`, `seerr.standard` | Recently requested on the start page, request section on the library page, onboarding step "Requests", account menu link, help articles on requests, request poster route | All of these, including search entries and "read more" links |
| Uptime Kuma | `KUMA_URL`, `KUMA_SLUG`, at least one entry in `kuma.dienste`; for the link `kuma.statusseite` | Status card on the start page, status section, services in the footer, outage banner in help | All of these |
| Tautulli, Plex | — (required) | Everything | Foyer does not work |

## Where things are stored

| What | Where | Contains |
|---|---|---|
| Sessions | Signed cookie `foyer_session` in the browser | Plex ID, name, libraries at sign-in, issue time. Libraries and filters are re-read from the Plex shares on every request (cached for an hour). |
| Onboarding progress | SQLite `FOYER_DB_PATH` | Plex ID, name, login times, progress, chosen devices |
| Settings from the web interface | SQLite `FOYER_DB_PATH`, table `einstellungen` | Per section the saved value, a revision, the time and the Plex ID of the owner who saved it |
| Posters | `FOYER_CACHE_DIR` | Cached images, keyed by title, kind, width and Plex image timestamp |
| Everything else | Memory | Cached source data; lost on restart and refilled |

The Plex token of a guest is used once at sign-in (to read identity and server access) and then discarded.
