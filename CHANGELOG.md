# Changelog

All notable changes to Foyer are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). While Foyer is `0.x`, a minor version may contain breaking changes; each one is marked **Breaking** below. Steps an operator has to do by hand are listed under **Upgrade notes** of that version.

## [0.1.0] - 2026-12-08

First release.

### Added

- Sign in with Plex (PIN flow). Access follows the server's shares and is re-checked with plex.tv at least hourly; the guest's Plex token is used once and not stored.
- Per-person library view: guests see only the libraries shared with them, share filters of the form `label!=…` are honoured, filters Foyer cannot evaluate hide all titles of that kind.
- Step-by-step device guides with a screenshot per step, a nine-step guided onboarding (progress saved per person, can be skipped and repeated) and a help section with a problem finder and searchable articles.
- Libraries and collections pages, recently added titles, a start page with a carousel and the running streams ("Now playing").
- Personal statistics and anonymous server statistics from Tautulli, for 30 or 365 days.
- Optional Seerr integration (recently requested titles, request guide) and optional Uptime Kuma integration (status card and outage banner). Both only read.
- Admin view for the Plex server owner: users, activity, running streams, server and libraries.
- `foyer.yaml` for everything guests see (server name, links, library texts and features, Seerr folders, status monitors); the file is optional and strictly validated.
- Docker image `ghcr.io/nichtlegacy/foyer` (`linux/amd64`, `linux/arm64`) with a hardened Compose file, a health check at `/api/health`, SQLite and image cache in volumes.
- `FOYER_ALLOW_HTTP` to allow an `http://` `FOYER_PUBLIC_URL` in production for a trusted LAN. Off by default; it removes the `Secure` flag from the session cookie and logs a warning at every start.
- Versioned SQLite schema (`PRAGMA user_version`) with ordered migrations that run automatically on start.
- Interface in German, prepared for further languages (`FOYER_LOCALE`, `FOYER_TIMEZONE`).
- `foyer.yaml` options for operators: `akzent` (accent colour of the interface), `hinweise` (short notes at fixed places: start, library, requests, help) and `sammlungen.ausblenden` (hide collections, for example technical ones, everywhere).
- `zuletzt.modus` (`bibliotheken` or `gemischt`) and `zuletzt: false` per library to control "Recently added" on the start page.
- Sign-in that ends in another browser than it started in (for example from a messenger's built-in browser) shows the account name and asks for confirmation first; the one-time key lives 5 minutes.
- Settings in the web interface (`/admin/einstellungen`, server owner only): name, accent colour, notes, "Recently added" mode, libraries (order, visibility, texts, quality, characteristics) and collections (hide, pin), with a reset per section and the effective configuration as YAML. A saved section replaces that section of `foyer.yaml`, and Foyer logs it at start. They are stored in the SQLite database (schema 2). `FOYER_SETTINGS_UI=false` makes the page read-only.
- `live.anzeigen` (default `true`): `false` turns "Now playing" off for everyone, on the server side (no card, no `/api/live` streams, no Tautulli request for it, no image release for running titles). Both `live` switches, `anzeigen` and `alleStreams`, can also be changed in the settings page (card "Gerade läuft"); an invalid saved `live` section turns the display off.
- A library hidden with `ausblenden` wins over `live.alleStreams: true`: its streams and images never appear in "Now playing", `/api/live` or the image proxy. While anything is hidden, only libraries Foyer knows and does not hide are released there.
- `sammlungen.oben`: collection titles (up to 100) that come first on "Sammlungen" and in onboarding.
- Safe updates: before a migration of an existing database Foyer writes a consistent copy `guide.db.schema-<old>.bak` next to it and does not migrate if that fails. The start log shows the version and the database schema (`[start] Foyer 0.1.0, database schema 2`), and the settings page shows them to the server owner. An upgrade test starts the current code from a frozen state of every earlier release (database, `foyer.yaml`, required variables). The release workflow refuses a tag that differs from the version in `package.json`. The compatibility promises are in [docs/install.md](docs/install.md#what-stays-compatible).
- Release images are built with SBOM and provenance attestations and signed with Cosign (verification: [SECURITY.md](SECURITY.md)). The base image is pinned by digest, and `LICENSE` and `NOTICE` are part of the image.

### Security

- Closed by default: every page, image, file, API and RSC or prefetch response needs a valid session; signed out, only `/login`, the sign-in API and `/api/health` exist.
- Signed sessions (HMAC-SHA256), `HttpOnly`, `SameSite=Lax`, `Secure` in production, 30 days without silent renewal; "Sign out everywhere" invalidates older sessions.
- CSRF check of the origin on non-GET requests, Content Security Policy with a nonce, `frame-ancestors 'none'`, `noindex`.
- Rate limits per IP for sign-in, PIN polling and the image proxy (`FOYER_TRUSTED_PROXIES`).
- The settings page is the first write path for the owner: fresh owner proof, `Origin` must match `FOYER_PUBLIC_URL`, rate limit, revision check in one transaction, fail closed for damaged sections ([docs/security-design.md](docs/security-design.md#settings-write-path)).
- Credentials only from the environment; Plex and Tautulli images only through Foyer's own proxy, which serves only what the viewer may see. Error messages and logs name variables and YAML paths, never values.
- Foyer checks its configuration at start and exits with a message instead of running with broken pages.
- An automated leak test builds the app and searches HTML, RSC, the client bundle and headers for the configured secrets, for the roles anonymous, restricted and owner.
- Hardened Compose file: read-only root file system, no capabilities, `no-new-privileges`, memory and process limits, port bound to `127.0.0.1`.

### Known limitations

See the [README](README.md#known-limitations) and [SECURITY.md](SECURITY.md#known-limits).
