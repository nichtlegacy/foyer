# Security and sign-in

This is the detailed design document. How to report a vulnerability, the threat model and what operators have to do are in [`SECURITY.md`](../SECURITY.md).

An inventory: who sees what, how sign-in works, where secrets go, what is tested and what the operator has to check by hand. Basis: [architecture.md](architecture.md) → Sign-in and session, Security, Images; [onboarding.md](onboarding.md) → Security. Where the code differs, the code wins and this file is updated with it.

Names in quotation marks are the German interface texts.

## Roles

| Role | Recognised by | Libraries |
| --- | --- | --- |
| Signed out | no valid `foyer_session` cookie | none |
| No share | Plex account valid, but not (or no longer) in `shared_servers` and not the owner. Gets no session at login; an old cookie (share revoked) counts as signed out | none |
| With share | Plex ID is in `shared_servers` of the configured Plex server | exactly the shared sections (`shared="1"`), all with `allLibraries="1"` |
| Admin (owner) | Plex ID = ID of the account behind `PLEX_TOKEN` (`/api/v2/user`) | all; `/admin` only if the session is `admin` AND the ID = owner ID (checked twice) |

Libraries, content filters and admin come from the shares on every request (cache 1 h), never from the cookie. The field `l` in the cookie is only the state at login and is not evaluated.

## Content filter

Shares on plex.tv can carry filters (`shared_servers`: `filterMovies`, `filterTelevision`, `filterMusic`, `filterAll`, `filterPhotos`). Plex hides titles that the filter matches from the person. Foyer evaluates these filters. The admin (owner) never has a filter, `/admin` stays unfiltered. "Gerade läuft" (now playing) by default shows only streams whose titles are visible to the person. With `live.alleStreams: true`, everyone signed in sees every running stream. Person and device name stay hidden in both cases.

**What is evaluated** (`src/lib/inhaltsfilter.ts`)

| Filter | Effect |
| --- | --- |
| `label!=A`, `label!=A,B` (several values separated by a comma, several conditions by `\|` or `&`, case-insensitive, `%20` and `&amp;` are resolved) | Titles with one of these labels are hidden |
| anything else (age rating `contentRating=…`, inclusion `label=X`, other operators, unreadable values) | **not evaluable: all titles of this kind are hidden** (fail closed). Does not occur today; once it does, the person sees no films or series in Foyer until the rule is supported there |

The labels per library come strictly from the cache (`cache.hole` with `streng`): never a state older than 10 min; once it has expired, the request waits for Plex, and if that fails, everything is hidden instead of the old state. The cached state of "Deine Geräte" (your devices) depends on libraries and filter. Tautulli does not name a reliable library in `get_history`. For the person's own devices and statistics moments, Foyer checks the title's library using the Plex metadata.

Which filter applies to what: `filterMovies` for film libraries, `filterTelevision` for series libraries (anime too), `filterMusic` for music, `filterAll` and unknown `filter…` fields with a value for all kinds, `filterPhotos` not at all.

**Labels per title** come from Plex: one request per library and excluded label, `/library/sections/<id>/all?label=<label ID>` (the label IDs from `/library/sections/<id>/label`), cached for 10 min, the same for everyone (`plex.ts` → `titelMitLabel`). Never a request per title or per page view; without a filter (the rule) none at all. For series the series' label counts; seasons and episodes belong to the series (`Meta.titelKey`). If the request failed or is incomplete, nothing is shown (fail closed): carousel, popular, statistics and collections report an error instead of data, the shelf appears without posters, the image proxy answers 502. A new label takes effect after 10 minutes at the latest.

**Where it is filtered** (`src/server/sichtbarkeit.ts`, the filter is in `session.filter`, per request from the shares)

| Place | Rule |
| --- | --- |
| Carousel (`neuHinzugefuegt`) | Titles with a label drop out before the selection; the cache is separate per filter (`slides:<library>:<filter>`) |
| Shelves on `/bibliothek` (`regale`) | the ten newest visible titles (out of the 40 newest) |
| "Gerade beliebt" (currently popular; `beliebt`) | hidden titles drop out of all three lists |
| Statistics "Du" (`statistikDu`) | top series and top films without hidden ones; "Dein längster Tag" (your longest day) and "Meiste Folgen" (most episodes) name no hidden title (heatmap and numbers still count everything, they name no title) |
| Your devices (`deineGeraete`) | "Zuletzt geschaut" (last watched) and "Bild umgewandelt bei …" (picture transcoded at …) name no hidden title; the numbers still count everything |
| Collections (`sammlungen`) | a collection is hidden if all of its entries are hidden (that is how Plex hides it too); otherwise it counts only the remaining ones. The entries per collection come from the `Collection` tags of the titles with a label (no request per collection) |
| Image proxy `/img/<ratingKey>/…` | a title, season, episode or collection that the filter matches: 404, before ETag and 304 (an ETag from a session without a filter confirms nothing) |
| Search | nothing is in the index: it contains only devices, fixed pages, help and the libraries' search words, no titles |

**What the filter does not change:** the library numbers ("N Titel", episodes, new in 7 days) and the stock without duplicates (start page "In Zahlen") come as sums from Tautulli or Plex and count hidden titles too; no title and no poster appears. Total plays and figures are numbers without a title.

## Visibility per page

**Foyer is available in full only to signed-in users. Signed out, only the login landing page appears, without header, footer, tab bar and search index.** Help, device guides, status and static content images are blocked as well.

"Share" means the role "With share" with its libraries. "No share" sees the same everywhere as "Signed out", and on `/login` additionally the notice "Dieses Plex-Konto hat keinen Zugang" (this Plex account has no access).

The sign-in page gets no addresses of the instance when signed out (Plex Web, Seerr, status page). Links to Seerr and the status page appear only for signed-in people and only if `seerr.url` or `kuma.statusseite` are set in foyer.yaml; there is no fallback to the internal addresses `SEERR_URL` and `KUMA_URL`. Foyer hides libraries with `ausblenden: true` in the user view, including the image proxy. Collections listed in `sammlungen.ausblenden` are removed from every list and their posters are refused by the image proxy (`metaVerborgen`), independent of any content filter. Operator notes (`hinweise`) are plain text rendered by React, one fixed key per place, and the component renders nothing without a session, so the sign-in page never carries one. The accent colour (`akzent`) is accepted only as `#rrggbb`, and only that value and a fixed text colour are set as custom properties on `<html>`; there is no free CSS from the configuration. With `live.alleStreams: true`, running titles and their images stay released. The admin view still shows the libraries for an overview.

| Place | Signed out / no share | With share | Admin | Source, protection |
| --- | --- | --- | --- | --- |
| `/` Start | redirect to `/login?next=…`, no page content | Carousel (films/series only, as far as shared), your devices (own Tautulli data), numbers (own libraries, total plays without names plus own share, popular only from own libraries), "Zuletzt hinzugefügt" (recently added; per library or mixed per `zuletzt.modus`, only shared, non-hidden libraries with `zuletzt` enabled, with content filter), "Zuletzt gewünscht" (recently requested) from Seerr, only with `SEERR_URL` and `SEERR_KEY` (without `requestedBy`; only requests whose target folder is mapped to one of the person's own, non-hidden libraries by `seerr.ordner` (or, without a folder, `seerr.standard`) from foyer.yaml, unknown folders never and with no fallback via fixed IDs; with a content filter only visible titles with a ratingKey, without 4K and declined requests; posters via `/wunschbild/<file>` only when signed in and only for files from this list, always 404 without Seerr) | as with share, all libraries | `daten.ts`, filter via `session.libs`, Tautulli via `session.plexId` |
| `/geraete`, `/geraete/<slug>` | redirect to `/login?next=…`, no page content | Guides and own devices | same | MDX, Tautulli per Plex ID |
| `/bibliothek` | redirect to `/login?next=…`, no page content | only the own libraries with numbers and posters, no names of the others | all | `regale`, `bestand`, `BIBLIOTHEKEN` |
| `/sammlungen` | redirect to `/login?next=…`, no page content | Collections of the shared, visible libraries | same | `sammlungen(session, bibliothek)` checks library and content filter |
| `/hilfe`, `/hilfe/<slug>` | redirect to `/login?next=…`, no page content | only blocks of the own libraries | all | `zugang.tsx`; what is not rendered is not in the RSC stream |
| `/statistik` | redirect to `/login?next=…`, no page content | "Du": only own data (`user_id` from the session). "Server" (`?bereich=server`): numbers of everyone without `user_id` and without names, never `top_users`; top titles and posters only from own libraries with content filter; moments without a title (strongest day, concurrent peak) because the history of everyone names no library; library names only through the kinds films, series, anime of the own libraries | same, all libraries | `statistikDu(session, tage, bereich)`, leak test "Bereich Server" |
| `/willkommen` | redirect to `/login?next=…`, no page content | Onboarding, own state from SQLite | same | Plex ID only from the session |
| `/admin` | redirect to `/login?next=…`, no page content | 404 | Admin view; for running streams also the player's IP and app version (only here, never in `/api/live` or on the start page; `live.test.ts` checks this) | `verlangeAdmin()` |
| `/admin/einstellungen` | redirect to `/login?next=…`, no page content | 404 | Settings page; owner only (session `admin` AND ID = owner ID, checked twice), everyone else gets a 404. Read-only with `FOYER_SETTINGS_UI=false`. Writing: [Settings write path](#settings-write-path) | `verlangeAdmin()`, `einstellungenDaten` checks again |
| `/login`, `/login/fertig` | Sign-in without page shell | redirect to the target | same | — |
| Start page "Gerade läuft" (`/api/live`) | 401; no content | With `live.anzeigen: false` nothing: no card or placeholder on the start page, `/api/live` returns no streams, and neither Tautulli nor Plex is asked for it (`live.ts → live`). Otherwise, default (`live.alleStreams: false`): only streams whose title the person sees anyway (library in `session.libs`, not hidden, content filter lets the title through; a stream without a checkable library or title drops out, as does everything if Plex or the filter is not evaluable): title, poster, device brand, technology, progress; never person or device name. With `live.alleStreams: true` all streams of the server as before | the same | `live.ts → sichtbareStreams`, tests `live-sicht.test.ts` |
| Search index (in the layout, ends up in the HTML and RSC) | is not created or rendered | Devices, fixed pages, help and search words of the own libraries (`extra`) | all | `grundIndex`, `hilfeIndex` |
| Account menu (RSC) | is not rendered | Name, avatar path `/img/avatar/<own ID>` | plus "Verwaltung" (admin) | `layout.tsx` |
| `/img/<ratingKey>/<poster\|art>` | 404; no content | only if the object is in a shared, visible library and the content filter lets it through, or, only with `live.anzeigen: true` and `live.alleStreams: true`, if the title is currently playing (`live.ts → laeuftGerade`, Tautulli state up to 30 s old); otherwise 404. By default there is no special release for running titles: display and image use the same library and content check | same check | `bilder.ts`, `bilder-kern.ts`, check before ETag/304 and file cache |
| `/img/avatar/<id>` | 404; no content | only their own | plus people with a share | `bilder.ts`, `fremderAvatarErlaubt` |
| `/api/auth/*` | PIN, poll, sign out | same | same | POST, origin check, rate limit |
| `/api/health` | `{"status":"ok"}` | same | same | no data |
| Metadata, OG image | neutral "Foyer" or "<name> Foyer", static OG image only "Foyer" (without server name) | same | same | `seo.ts` |
| `robots.txt`, `X-Robots-Tag` | everything blocked except Discordbot (link preview, sees only `/login` when signed out), `noindex` on every response | — | — | `robots.ts`, `next.config.ts` |
| `sitemap.xml` | 404, no content | empty sitemap | same | `sitemap.ts` |
| `public/fixtures/*` | 404 | 404 in production | same | `proxy.ts`, `.dockerignore` |
| `public/anleitungen`, `public/hilfe`, `public/marken` | 404; only `/marken/plex.svg` belongs to the login allowlist | static files, `private, no-cache` | same | `proxy.ts`, `next.config.ts` |

## Access gate and public exceptions

`src/proxy.ts` runs in Next.js 16.4.5 with the Node runtime on **every** request, including static files, unknown routes, RSC and prefetch. Outside the allowlist it first checks signature and expiry with `verifySession` (`node:crypto`), then, through `pruefeCookie`, the same shares, reconciliation age and revocation as `getSession`. If there is no secret of at least 32 characters, everything outside the allowlist stays blocked. `FOYER_DATA=fixtures` opens things only outside production.

The full pre-check is necessary: Next renders child pages in parallel; a layout alone does not prevent their content from appearing in the RSC stream, and it is not always executed again on navigation. It also protects files from `public/` after a share is revoked. The additional check in `src/app/layout.tsx` uses `getSession()` and redirects to the sign-in without a session. Only the exact paths `/login` and `/login/fertig` are exempt. For this the proxy overwrites `x-foyer-pfad` and `x-foyer-ziel` from the request; foreign headers open no access. Without a session no navigation, footer, tab bar and search are rendered. Route handlers still check their session themselves, and `/img` no longer allows public backdrops either.

**Complete allowlist:**

- `/login`, `/login/fertig`
- `/api/auth/pin`, `/api/auth/pruefen`, `/api/auth/logout`, `/api/health`
- `/_next/static/…` (bundled scripts, CSS, fonts); only in development mode also `/_next/webpack-hmr`
- `/favicon.ico`, `/icon.svg`, `/apple-icon.png`, `/icon-<name>.png` (name: only lowercase letters, digits and hyphens)
- `/manifest.webmanifest`, `/robots.txt`, `/opengraph-image.png`
- `/marken/plex.svg` for the Plex sign-in button

`/_next/image` is explicitly **not** a public asset: the image optimiser could otherwise serve protected images from `public/`. Further `/login/…`, `/api/auth/…` or `/marken/…` paths are not released. Metadata and manifest use the configured display name. The static OG image shows "Foyer". The sitemap contains no addresses and is 404 without a session.

Blocked pages return a redirect without page content to `/login?next=<safePath>`. Query parameters are kept, Next's `_rsc` parameter is dropped. APIs return an empty 401, images and files an empty 404; write requests get no login redirect. All blocking responses carry `no-store`. The existing origin check continues to block foreign write requests with 403.

Caches: HTML and RSC of all pages are dynamic (`private, no-cache, no-store`), auth responses `no-store`, protected images `private, no-cache` with ETag (the browser asks again after every account switch, the server checks before the 304), errors `no-store`. The in-memory cache (`cache.ts`) holds only data that is the same for everyone (per library, per ratingKey) or keyed per person (`geraete:<plexId>`, `slides:<library:filter>`, label lists `plex:label:<library>:<label>`); the selection by share happens afterwards. Next caches (`use cache`, `unstable_cache`, `revalidate`) are not used.

## Sign-in

1. "Mit Plex anmelden" (sign in with Plex): the browser creates the PIN at plex.tv itself (`POST plex.tv/api/v2/pins?strong=true` with Foyer's client ID, CSP `connect-src https://plex.tv`) and reports ID and code to `POST /api/auth/pin?next=…`. Reason: on its sign-in page Plex shows the address and location of whoever created the PIN; if the server creates it, everyone sees the IP address and location of the server. Also, plex.tv limits PINs to 25 per address in 5 minutes (429, shown in Foyer as "Zu viele Versuche", too many attempts); created by the server, all sign-ins would share this limit. Plex then shows "This application is at foyer.example.com" (the origin of the page) instead of the address and location of the server. Condition: the page runs under the same host as `FOYER_PUBLIC_URL` (return address), otherwise app.plex.tv aborts the sign-in and redirects to plex.tv; in development, therefore, through the machine's LAN address (e.g. `http://192.168.1.10:3310`), not `127.0.0.1`. The client ID (`foyer-` + 24 hex digits, derived from the secret) is not secret. The server checks the reported PIN once at plex.tv (unknown or broken: 400, no cookie) and stores ID and code in a signed cookie `foyer_pin` (HttpOnly, SameSite=Lax, path `/api/auth`, 10 min). Response: the address `app.plex.tv/auth#?…&forwardUrl=<FOYER_PUBLIC_URL>/login/fertig?next=…`. Only the server still fetches the token (step 3); it never reaches the browser.
2. Mouse and keyboard: a popup, opened immediately on click. Touch devices (phone, tablet, in-app browser): the same window goes to Plex. If the popup is blocked or invisible: "In diesem Fenster anmelden" (sign in in this window) with the same PIN.
3. The originating page calls `POST /api/auth/pruefen` every 2 s. `/login/fertig` (return from Plex) polls by itself. With the matching signed PIN cookie, a confirmed PIN sets the session automatically. The other window then also gets "ok" through the session. The popup closes and a return in the original window goes straight to the target.
4. The return can land in a different browser, for example when an in-app browser hands off to the Plex app or when Google or Apple sign-in opens the system browser. The return address carries a random key `w` (`src/server/ruecksprung.ts`, 18 bytes, in memory, 5 min). Without the matching PIN cookie, `/login/fertig` polls with the key and asks "Als <Plex display name> anmelden?" (sign in as this Plex account?). The server keeps the verified account for the confirmation. An explicit form POST to `/api/auth/pruefen` uses the shared Origin check and atomically consumes the key before setting a session for that account. The return page removes the key from the address bar and history. Treat the key as private until it expires or is redeemed. A container restart forgets open keys.
5. The server uses the person's Plex token exactly once: `/api/v2/user` (ID, name) and `/api/v2/resources` (does it contain the configured Plex server?). Afterwards it fetches `shared_servers` fresh with the admin token. If the server or the share is missing: "kein Zugang" (no access), no session (an older session in the browser is deleted). The token is neither stored nor logged nor given to the browser.
6. Target: `/willkommen` as long as onboarding is open, otherwise `next` (only paths in Foyer, `sichererPfad`) or `/`.

Error states in the interface: plex.tv unreachable, too many attempts, PIN expired (9 min of polling), popup blocked, no access, share revoked (at the next visit to `/login`), reconciliation with plex.tv missing.

A note on the token: plex.tv lists the sign-in as a device "Foyer" among the person's authorised devices. Foyer no longer has the token after login; the person can remove the entry in Plex under Account → Authorized devices. A revocation by Foyer itself is not built in (see Open questions).

## Session

| Point | Implementation | Reason |
| --- | --- | --- |
| Format | `base64url(JSON).base64url(HMAC-SHA256)` with `FOYER_SESSION_SECRET` (≥ 32 characters), constant-time comparison | The content (Plex ID, name, libraries at login, issue time) is not secret from the person themself; encryption would add nothing, the signature prevents forgery |
| Flags | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production | Lax so that the return from Plex (top-level GET) brings the session along; Secure behind the reverse proxy (TLS ends there, the browser sees https). Exception, only on explicit opt-in: with `FOYER_ALLOW_HTTP=true` and an `http://` `FOYER_PUBLIC_URL` the flag is dropped (a browser would discard the cookie over http), and Foyer logs a `[security]` warning at every start. The session then travels in clear text; meant for a trusted LAN only. The default stays https-only |
| Duration | 30 days from login, no silent renewal | Foyer is visited rarely; a renewal would need cookie writes on every request. The hourly reconciliation, not the duration, protects against the actual harm (a revoked share) |
| Share reconciliation | `shared_servers` every 1 h; if the last success is older than 6 h or missing, nobody counts as signed in | Revocation takes effect after 1 h at the latest; a plex.tv outage never opens things based on the cookie state |
| Sign out | `POST /api/auth/logout` deletes session and PIN cookie | — |
| Sign out on all devices | Account menu; stores `abgemeldet_ab` per Plex ID in SQLite, every session issued up to then no longer counts | Protection for a lost device or a copied cookie without a session database. If SQLite is not readable or not writable, no session counts (log `[session]`), and "Auf allen Geräten abmelden" reports an error instead of silently doing nothing: without the sign-out time it cannot be checked whether a session was revoked (fail closed). The data volume must be writable ([install.md](install.md)) |
| Session fixation | The session is created only on the server after a confirmed PIN; a cookie set by someone else is not valid without the secret | — |
| CSRF | `src/proxy.ts`: every non-GET request with a foreign origin → 403, likewise `null` origin, unless the browser reports `Sec-Fetch-Site: same-origin` (form POSTs such as sign out send `null` because browsers send `null` under a `no-referrer` referrer policy); server actions additionally check origin against host themselves | — |
| Open redirect | `next` only `/…`, not `//` or `/\`, without spaces (`sichererPfad`), on PIN, poll, login page and return | — |
| Fixture mode | `FOYER_DATA=fixtures` applies only outside `NODE_ENV=production`; ignored in production | otherwise every visitor would be admin |

## Settings write path

The settings page (`/admin/einstellungen`, [configuration.md](configuration.md#settings-in-the-web-interface)) is the first way for the owner to **write** from the interface. It has two Server Actions, `speichere` and `setzeZurueck` (`src/app/admin/einstellungen/actions.ts`); the whole chain lives in `src/server/einstellungen.ts`. Every action runs these checks in this order, and the first failure ends it:

| # | Check | Failure |
| --- | --- | --- |
| 1 | Session with the `admin` flag | `gesperrt` |
| 2 | Fresh proof that the person is the owner: the owner ID comes from the shares read strictly (`ownerIdFrisch`, no stale state after a source error); if plex.tv cannot be reached and there is no fresh state, the action is refused | `fehler` (temporary) or `gesperrt` |
| 3 | `Origin` header must be present and equal the origin of `FOYER_PUBLIC_URL` (test mode: the origin of the request). This comes on top of the origin check in `src/proxy.ts` and the one in Next.js, which lets a request without `Origin` through | `gesperrt` |
| 4 | `FOYER_SETTINGS_UI` must allow writing | `gesperrt` |
| 5 | Rate limit, one shared limit for all settings actions per owner (30 per minute) | `limit` |
| 6 | Input check: section name and revision, the section with the same building blocks as `foyer.yaml`, then the **merged** configuration with the full schema; the saved value is at most 64 KiB | `ungueltig` (with the paths of the fields, never values) |
| 7 | Saving `bibliotheken` only: Plex must deliver a current library list (at most 30 seconds old, `sektionenFrisch`), because the list is built from it. Resetting needs no Plex | `quelle` (temporary) |
| 8 | Revision comparison and write in **one** transaction (`begin immediate`): if the revision differs from the stored one, nothing is written | `konflikt` |
| 9 | Log line `[settings] <section> changed` or `reset`, without values | — |

Actions never call `notFound()` and never throw to the client: a refusal is a result `{ ok: false, grund }`, so the interface can say why. Which reason a person without an admin claim gets is always only `gesperrt`, nothing more. After a success the action calls `refresh()`.

**Fail closed.**

- `instanz()` reads a cheap revision sum and SQLite's `PRAGMA data_version` from the database on every call and parses only when one of them changed. A row edited by hand without a new revision is therefore noticed too, and a damaged one locks at once. If the database exists but cannot be read, `instanz()` throws and the request fails, like the session check, instead of showing something hidden.
- A stored section that is invalid or too large: for `bibliotheken` all libraries count as hidden, for `sammlungen` all collections do, until the owner resets the section. An invalid `live` section turns "Gerade läuft" off (`anzeigen: false`, `alleStreams: false`, regardless of `foyer.yaml`), because falling back to `foyer.yaml` could show running streams the owner switched off. Invalid `allgemein`, `zuletzt` or `hinweise` fall back to `foyer.yaml`. One log line names the section.
- `FOYER_SETTINGS_UI=false` blocks writing only. Stored settings are never ignored: that would make hidden libraries and collections visible.
- Resetting keeps the row and its revision counter, so an old tab cannot overwrite a newer state.

**Hiding is presentation, not an access lock.** `ausblenden` (libraries and collections) decides what Foyer shows. Who may see a title is decided by the share in Plex, and a hidden library stays shared there. The settings page says so too. Hidden libraries and collections are removed from lists, "Now playing" (also with `live.alleStreams: true`) and from the image proxy. With `live.alleStreams: true` this is an allowlist as soon as anything is hidden: only a stream or image whose library is known and not hidden is released (`live.ts → liveFrei`), so a hidden library that was created again in Plex under a new ID stays out while the cached library list is still the old one. In that case the release also requires a library list from Plex that is at most 30 seconds old (`live-freigabe.ts`, `plex.ts → sektionenFrisch`, fail closed without it): with the usual list (up to 1 hour old) a library renamed to a hidden name would stay visible to people without a share. The stream list from Tautulli is read strictly as well (`aktiveStreams(true)`, at most 30 seconds old, no stale state after an error), for the display and for the image release; only the admin view keeps the last known state and reports the outage. An open start page drops its streams as well when a reload of `/api/live` brings no list (`src/lib/live.ts`), and a regularly shared image never waits for Tautulli: the image proxy asks the live release only when the normal check does not grant the image. With `live.alleStreams: true` and a hidden library, that normal check uses the same fresh library list (at most 30 seconds old), so it never grants what the live release already refuses. "At most 30 seconds old" is the age of the list when a request reads it: the display reads it after Tautulli has answered and filters at once; the image proxy reads it at the start of a request and decides on that reading, also when it then has to wait for the title's metadata from Plex (bounded by the request time limit). An image that was delivered stays in the browser. The price is availability: in that configuration the image proxy answers 404 for every image while Plex does not deliver the library list, also for images that are already in the file cache.

**No caches that ignore the setting.** Results that are filtered by hiding or pinning must carry the settings in their cache key, or be filtered after reading from a cache that holds the unfiltered data. The collections cache holds the unfiltered state, and `ausblenden` and `oben` (and the library list) are applied on every read, so a change applies to the next request without waiting for a cache to expire. A cache that stores a filtered result without the setting in its key would show hidden titles after a change.

The write path is covered by unit tests (`einstellungen-*.test.ts`, `instanz.test.ts`, `live.test.ts`).

## Secrets

| Value | Where used | How |
| --- | --- | --- |
| `PLEX_TOKEN` | `plex.ts` (libraries, metadata, `shared_servers`, owner), `bilder.ts` (`/photo/:/transcode`) | only in the `X-Plex-Token` header, never in a URL |
| `TAUTULLI_KEY` | `tautulli.ts` | in the POST body to Tautulli, never in a URL |
| `SEERR_KEY` | `seerr.ts` (optional, only together with `SEERR_URL`; without both there is no Seerr in the interface) | in the `X-Api-Key` header to Seerr, never in a URL; only GET on requests, titles and image cache |
| `FOYER_SESSION_SECRET` | `sitzung.ts` (HMAC), `proxy.ts` (access gate), `plex.ts` (`clientId` = SHA-256 derivation, public in the Plex address; the secret cannot be computed back from it) | server only |
| The person's Plex token | `plex.ts` → `anmelden` | used once, not stored |
| Uptime Kuma | public status page, no key; optional (`KUMA_URL` and `KUMA_SLUG`), only the monitors from `kuma.dienste` in foyer.yaml are queried; a monitor without a measurement is "unknown" only itself, and a missing heartbeat does not make the whole status request fail | — |

Addresses with a user name and password (`https://user:pass@host`) are rejected in the environment and in foyer.yaml; credentials have their own variables. Errors from `abruf()` never carry the URL (`QuelleFehler`), logs name only the source and the kind of error. The leak test searches for the values in `.next/static`, in the HTML, in the RSC stream and in the response headers.

## Rate limiting

Per IP: PIN 10 immediately, then 10/min; poll 40 immediately, then 1/s; images 200 immediately, then 10/s. The IP is the n-th entry **from the right** in `X-Forwarded-For`, n being `FOYER_TRUSTED_PROXIES` (default 1: the last entry, appended by your own reverse proxy; 0 ignores the header). What a client sends itself stands to the left of that and never counts. This holds only as long as the container is reachable exclusively through the reverse proxy (port bound locally only, see [reverse-proxy.md](reverse-proxy.md)); otherwise anyone can set the header freely. If a CDN or another proxy that appends its address sits in front of your own proxy, `FOYER_TRUSTED_PROXIES` has to be higher by their number, otherwise everyone behind the same edge shares one limit. The counters live in memory per container and start over after a restart.

## Tests

- `npm test`: `proxy.test.ts` (complete allowlist, matcher including files/prefetch, signature, expiry, foreign cookies, missing secret, fixture mode, full check, safe targets and overwritten headers), `sitzung.test.ts` (signature, expiry, PIN), `session.test.ts` (reasons for no session, shares instead of cookie, reconciliation older than 6 h, "on all devices", fixture mode never in production, cookie flags), `anmeldung.test.ts` (mocked plex.tv: owner, shared, without resource, without share, newly invited, plex.tv hiccup, token only to plex.tv), `plex.test.ts` (parser, self-closing share, mapping), `bilder.test.ts` (foreign library, ETag after account switch, empty share, content filter: 404 before the 304, 502 on a Plex error), `inhaltsfilter.test.ts` (parser: labels, separators, not evaluable), `sichtbarkeit.test.ts` (titles, collections, fail closed), `daten-filter.test.ts` (carousel, shelves, popular, collections with filter, cache per filter), `ratelimit.test.ts`, `onboarding.test.ts` (open redirect), `nutzer.test.ts` (sign-out time, adding the column afterwards), `admin-zugriff.test.ts`.
- `npm run test:leak` against the real build with a mock plex.tv: roles signed out, no share, 1+2, owner across all pages from `src/app` and all MDX slugs as HTML and RSC; without a session or share only a redirect without page content or empty error responses; every file from `public/` outside the allowlist and every protected route handler, the image optimiser, RSC prefetch with forged headers and invalid cookies; login without page shell or search index; no credentials, `private`/`no-store`, no library names without a share; image proxy per role; `/fixtures` 404; robots and sitemap; login from the reported PIN (CSP for plex.tv, broken or unknown PIN 400) through to the session with cookie flags, CSRF, open redirect, "kein Zugang" and "sign out on all devices"; plus a mock Seerr, mock Kuma and mock Tautulli with successful responses (requests from shared, foreign, hidden and unmapped libraries including `/wunschbild`; a running stream of a title the restricted person may not see must appear nowhere with title, poster, person and device, not in `/api/live` and `/img` either; IP and app version only for the owner on `/admin`); plus the content filter against a mock Plex: a role with `label!=4K` does not see the title with the label on start, library, statistics and in collections (HTML and RSC), its image and that of the pure collection is 404, a role without a filter sees everything, one with a non-evaluable filter sees no films, the owner stays unfiltered.
- `src/server/einstellungen.leak.test.ts` (part of `npm run test:leak`, helpers in `src/server/leak-helfer.ts`) covers the [settings write path](#settings-write-path) with real HTTP requests against the build, including real Server Action calls (`POST` to the page URL with `Next-Action: <ID>` taken from `.next/server/server-reference-manifest.json`, the same ID that is in the client bundle): `/admin/einstellungen` as HTML, RSC and prefetch (signed out redirect, guest 404, owner without credentials and without secrets in the shown YAML); writes refused with the state unchanged in the database (guest with a known action ID, no cookie, foreign origin, no `Origin` header, stale revision, invalid and oversized values, rate limit of 30 per minute that a guest cannot use up); effect on other people on the next request (hiding a shared library or collection removes names, titles, posters, "Now playing" and the image proxy including a previously valid ETag, pinning, reset to `foyer.yaml`, name, note and accent only for signed-in people and never the note on `/login`); fail closed with an invalid or oversized row written directly into the database, and `FOYER_SETTINGS_UI=false` on the same database; plus `live.alleStreams: true` against the build: running titles from a shared and from a not shared library appear with posters through the live release, hiding a library removes its stream, "Now playing" entry and images (also with a previously valid ETag), and an invalid stored library list empties "Now playing" and refuses all live images.

## Manual checks (before going live)

Possible only with real accounts; the automated tests use a mock plex.tv.

1. Desktop (Firefox or Chrome): `/bibliothek` → "Mit Plex anmelden" → popup → confirm in Plex. Expected: the popup closes, the page lands on `/willkommen` (first time) or `/bibliothek`.
2. iPhone Safari and Android Chrome: the same. Expected: no popup, the page goes to Plex and back to the target after confirmation. Check whether the installed Plex app intercepts the `app.plex.tv` link; if so, note it.
3. In-app browser (open a link in WhatsApp or Instagram): as 2.
4. Block the popup (browser setting): expected "Das Plex-Fenster wurde blockiert" (the Plex window was blocked), "In diesem Fenster anmelden" leads to the target.
5. With a Plex account without a share: expected "Dieses Plex-Konto hat keinen Zugang", no session.
6. Revoke the share of a library for a test account, wait at most 1 h: the library disappears; revoke the whole share: signed out, `/login` shows "kein Zugang".
7. Sign in two browsers, use "Auf allen Geräten abmelden" in one: the other is signed out on the next load.
8. In Plex under Account → Authorized devices: the entry "Foyer" is visible; removing it changes nothing about the Foyer session (intended).
9. Behind the reverse proxy after login in the developer tools (Storage → Cookies): `foyer_session` with `Secure`, `HttpOnly`, `SameSite=Lax`.
10. `curl -s -o /dev/null -w '%{http_code}' "${FOYER_PUBLIC_URL%/}/fixtures/avatar.webp"` → 404.

## Open questions

- Content filter: age rating (`contentRating`) and inclusion (`label=X`) are not evaluated; if that applies to a share, the person sees no films or series in Foyer (see Content filter). Support them when needed, as soon as a share carries something like that. The library numbers still count hidden titles.
- Revoke the Plex token at plex.tv after login? That would need a verified endpoint; not built so far because it is unverified.
- Plex Home (managed users) does not occur today (only the owner in the Home). If it does, check whether these accounts appear in `shared_servers`.
