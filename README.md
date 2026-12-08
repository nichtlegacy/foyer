<div align="center">

<img src="src/app/icon.svg" width="80" height="80" alt="Foyer logo: an open book with a play symbol on the right page, in Plex yellow on a dark tile">

# Foyer

**Self-hosted onboarding and wiki for the people you share your Plex server with.**
<br>
Guests sign in with Plex, see only what you shared with them, set up their devices step by step and look up their own stats. No accounts to manage, no data of its own beyond a small SQLite file.

[![CI](https://github.com/nichtlegacy/foyer/actions/workflows/ci.yml/badge.svg)](https://github.com/nichtlegacy/foyer/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/Node-24-5FA04E?logo=nodedotjs&logoColor=white)](package.json)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?logo=docker&logoColor=white)](https://github.com/nichtlegacy/foyer/pkgs/container/foyer)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[Website](https://foyer.nichtlegacy.com) • [Overview](#overview) • [Features](#features) • [Screenshots](#screenshots) • [Quick start](#quick-start) • [How it works](#how-it-works) • [Configuration](#configuration) • [Security](#security) • [Development](#development) • [Docs](docs/README.md)

<a href="docs/screenshots/start.webp"><img src="docs/screenshots/start.webp" width="760" alt="Foyer start page in dark mode: a large featured title with its details and a Watch in Plex button, and the streams running right now below"></a>

</div>

## Overview

Sharing a Plex server means answering the same questions again and again: which app on which TV, why a film stutters, what is in which library, how to ask for something. Foyer answers them in one place, in the order a new guest needs them.

A guest signs in with their Plex account. Foyer checks the share on plex.tv, shows only the libraries that were shared with that person, walks them through setting up each device and keeps a help section for the common problems. You, as the owner, get a small admin view of users and running streams. The pages that talk about your server (name, libraries, quality, links) come from one YAML file, not from the code.

The project stays deliberately:

- **closed by default** — every page, image and static file needs a valid session; logged out, only `/login` exists.
- **read-only towards your services** — Foyer only reads from Plex, Tautulli, Seerr and Uptime Kuma.
- **small to run** — one container, one SQLite file, one image cache, no external database.
- **honest about its limits** — see [Known limitations](#known-limitations).

> Unofficial hobby project. Not affiliated with Plex or any of the other services it talks to — see [Disclaimer](#disclaimer).

## Features

- **Sign in with Plex**: Plex PIN sign-in. Access follows your Plex shares and is re-checked at least hourly, so a revoked share stops working at the next successful check (during a plex.tv outage, the last known shares stay valid for up to six hours). Foyer uses the guest's Plex token once and does not store it.
- **Per-person library view**: guests see only the libraries shared with them. Plex sharing filters of the form `label!=…` are honoured; any filter Foyer cannot evaluate hides all titles of that type instead of leaking them.
- **Device guides**: step-by-step setup guides, with screenshots where they help, for Samsung, LG, Android TV and Fire TV, Apple TV, iPhone and iPad, Android, PlayStation, computers and browsers, Plezy and Infuse, plus a privacy guide.
- **Guided onboarding**: nine steps (welcome, devices, one guide per device, privacy, libraries, collections, requests, tour, done). Progress is saved per person, can be skipped and can be repeated.
- **Help section**: a "What is wrong?" finder and 22 articles in five areas (playback, requests, account, devices, outages; the request articles only appear with Seerr), searchable with `Ctrl K` or `/`.
- **Libraries and collections**: what each library contains and at what quality, recently added titles and a poster wall of the Plex collections in each library.
- **Statistics**: personal stats (hours, trend, when and on what you watch, top titles) and anonymous server stats from Tautulli, for 30 or 365 days. Never other people's names.
- **Now playing**: running streams on the start page, by default only titles the viewer could see anyway, never who is watching. The operator can turn it off (`live.anzeigen`).
- **Requests via Seerr** (optional): recently requested titles, request guide, request status help.
- **Service status via Uptime Kuma** (optional): a status card and a banner in the help section when a monitor reports an outage.
- **Admin view**: for the Plex server owner only; users, activity, running streams with player details, server and libraries.
- **Settings in the web interface**: the server owner changes name, accent colour, notes, the order and visibility of libraries, which collections are hidden or pinned and whether "Now playing" is shown on a settings page, with no file editing and no restart. `foyer.yaml` stays the base ([docs/configuration.md](docs/configuration.md#settings-in-the-web-interface)).
- **Your own touch** (all in `foyer.yaml`, no rebuild): accent colour, short notes of your own at fixed places (for example your request rules) and hiding technical collections such as Kometa's "1080p Movies".
- **Updates that keep your data**: the database is copied automatically before every migration, versions can be skipped, and settings are not renamed without a transition ([docs/install.md](docs/install.md#upgrading)).
- **Language**: German today, prepared for more ([docs/translations.md](docs/translations.md)). Time zone is configured separately.

## Screenshots

All screenshots show generated test data, not a real server.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/bibliothek.webp" alt="Library page with counts of libraries, films, series and anime, and the three steps by which a request ends up in Plex"></td>
    <td width="50%"><img src="docs/screenshots/hilfe.webp" alt="Help page with a list of common problems and the checklist for the selected one, a film that stutters or loads slowly"></td>
  </tr>
  <tr>
    <td align="center"><sub>Libraries: what is there and how new titles arrive</sub></td>
    <td align="center"><sub>Help: pick the symptom, get a checklist</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/statistik.webp" alt="Personal statistics for the last 30 days: hours watched, number of plays, a bar chart per day and a heat map of when the person watches"></td>
    <td width="50%"><img src="docs/screenshots/onboarding.webp" alt="First onboarding step: welcome message, the six things that follow, and a Start setup button"></td>
  </tr>
  <tr>
    <td align="center"><sub>Statistics: your own numbers, per day and hour</sub></td>
    <td align="center"><sub>Onboarding: first step</sub></td>
  </tr>
</table>

<details>
<summary><strong>Mobile</strong></summary>
<br>
<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/start-mobil.webp" alt="Start page on a phone: featured title, Watch in Plex button and a bottom tab bar"></td>
    <td width="50%"><img src="docs/screenshots/geraete-mobil.webp" alt="Devices page on a phone with tiles for Samsung, LG, Android TV and Fire TV, and Apple TV"></td>
  </tr>
  <tr>
    <td align="center"><sub>Start</sub></td>
    <td align="center"><sub>Devices</sub></td>
  </tr>
</table>
</details>

## Quick start

Docker Compose is the recommended way to run Foyer. You need a Plex server and Tautulli; Seerr and Uptime Kuma are optional.

```bash
mkdir foyer && cd foyer
curl -fsSLO https://raw.githubusercontent.com/nichtlegacy/foyer/main/compose.yaml
curl -fsSL  https://raw.githubusercontent.com/nichtlegacy/foyer/main/.env.example -o .env
curl -fsSL  https://raw.githubusercontent.com/nichtlegacy/foyer/main/foyer.example.yaml --create-dirs -o config/foyer.yaml
```

1. Fill in `.env`: `PLEX_URL`, `PLEX_TOKEN`, `TAUTULLI_URL`, `TAUTULLI_KEY`, `FOYER_PUBLIC_URL` and a `FOYER_SESSION_SECRET` (`openssl rand -base64 48`). Leave optional values empty or delete the lines.
2. Edit `config/foyer.yaml`: at least `name`, and your libraries if you want texts and quality notes. Every key is optional.
3. Start it:

```bash
docker compose up -d
curl -s http://127.0.0.1:3310/api/health          # {"status":"ok"}
```

Expected: `docker compose ps` shows the container as `healthy`. Foyer listens on `127.0.0.1:3310` only; put a reverse proxy with HTTPS in front of it, send HSTS from there (Foyer does not), and set `FOYER_PUBLIC_URL` to that address ([docs/reverse-proxy.md](docs/reverse-proxy.md)). Database and image cache live in Docker named volumes, so there is nothing to `chown`. Plex sign-in sends the browser back to `FOYER_PUBLIC_URL`, so it has to be an address the guest's browser can reach.

If a variable is missing or invalid, Foyer logs the names (`[config] …`, never values) and exits instead of running with broken pages; read the reason with `docker compose logs foyer`. No HTTPS yet, only a trusted LAN? `FOYER_ALLOW_HTTP=true` allows an `http://` address, at the price of unencrypted session cookies ([docs/install.md](docs/install.md#plain-http-on-a-trusted-network)). Full walkthrough, updates and volumes: [docs/install.md](docs/install.md).

## How it works

```mermaid
flowchart LR
  guest["Guest<br/>browser"] -->|"HTTPS"| proxy["Reverse proxy<br/>HTTPS, HSTS, X-Forwarded-For"]
  proxy --> foyer["Foyer<br/>Next.js, one container"]
  foyer -->|"PIN sign-in, shares"| plextv["plex.tv"]
  foyer -->|"libraries, posters"| plex["Plex server"]
  foyer -->|"history, stats"| tautulli["Tautulli"]
  foyer -.->|"requests, optional"| seerr["Seerr"]
  foyer -.->|"status page, optional"| kuma["Uptime Kuma"]
  foyer --- db[("SQLite<br/>onboarding progress")]
  foyer --- cache[("Image cache")]
```

- **Plex decides who gets in.** A session exists only for the owner and for accounts in the server's shares. Shares are re-read from plex.tv at least hourly; the cookie never extends them.
- **Credentials stay on the server.** Plex and Tautulli keys never reach the browser, a URL or a log. Posters go through Foyer's own image proxy, which only serves what the viewer may see.
- **Pages are rendered per request** with a nonce-based Content Security Policy. Guides and help articles are MDX, compiled at build time.
- **Cached, not stored.** Source data is cached in memory and warmed in the background; if a source is down, Foyer shows the last state with its age or an error, never a silent empty page. The one exception is "Now playing", which stays empty rather than show a stream that may have ended.

Details: [architecture](docs/architecture.md), [pages](docs/pages.md), [onboarding](docs/onboarding.md), [statistics](docs/statistics.md).

## Configuration

Credentials and internal addresses live in the environment, everything visible to guests in `foyer.yaml`. Most display options can also be changed by the server owner on the settings page of the web interface; what is saved there overrides the same section of `foyer.yaml` ([details](docs/configuration.md#settings-in-the-web-interface)).

| What | Where | Reference |
|---|---|---|
| Plex, Tautulli, Seerr, Uptime Kuma, session secret, public address | `.env` (template: [`.env.example`](.env.example)) | [docs/configuration.md](docs/configuration.md#environment-variables) |
| Server name, accent colour, notes, libraries, hidden collections, Seerr folders, status monitors, live view | `foyer.yaml` (template: [`foyer.example.yaml`](foyer.example.yaml)) | [docs/configuration.md](docs/configuration.md#foyeryaml) |
| Compose file, volumes, updates, health check | [`compose.yaml`](compose.yaml) | [docs/install.md](docs/install.md) |
| Unraid | [`deploy/unraid/foyer.xml`](deploy/unraid/foyer.xml) | [docs/install.md](docs/install.md#unraid) |
| Reverse proxy, HTTPS, Plex sign-in redirect | Caddy, nginx | [docs/reverse-proxy.md](docs/reverse-proxy.md) |

Seerr and Uptime Kuma are optional and only active when both of their settings are present (`SEERR_URL` and `SEERR_KEY`, `KUMA_URL` and `KUMA_SLUG`). Without them, every part of the interface that depends on them disappears, including the matching help articles.

## Security

- Nothing is public except `/login`, the sign-in API, `/api/health` and a few neutral app assets. The proxy checks the session on every request, including static files, RSC and prefetch.
- Sessions are signed (HMAC-SHA256), `HttpOnly`, `SameSite=Lax` and `Secure` in production (unless you opt into plain HTTP with `FOYER_ALLOW_HTTP`); 30 days, no silent renewal. "Sign out everywhere" invalidates older sessions.
- Non-GET requests are checked against the origin (CSRF), responses carry a CSP with a nonce, `frame-ancestors 'none'` and `noindex`.
- Login, PIN polling and the image proxy are rate-limited per IP. This relies on `X-Forwarded-For` from your reverse proxy (counted from the right, `FOYER_TRUSTED_PROXIES`), so Foyer must only be reachable through it (the Compose file binds to `127.0.0.1`). HTTPS and HSTS are the proxy's job.
- Secrets only come from the environment; an automated leak test builds the app and searches HTML, RSC, the client bundle and headers for the configured values.

How to report a vulnerability, the threat model, what operators have to do and the known limits are in [SECURITY.md](SECURITY.md). The complete picture (roles, visibility per page, content filters, session details, manual checks before going live) is in [docs/security-design.md](docs/security-design.md).

## Known limitations

Security-related limits (share changes take up to an hour, rate limits per container, and more) are in [SECURITY.md](SECURITY.md#known-limits).

- The interface and all guides are German. Other languages are prepared but there is no second one yet.
- Foyer needs Plex shares. Accounts that are not in your server's shares cannot sign in.
- Plex Home managed users without their own plex.tv account cannot sign in: sign-in is the Plex PIN flow, which needs a plex.tv account.
- `PLEX_TOKEN` must be the owner's token: only the owner sees the server's shares.
- `FOYER_PUBLIC_URL` must be reachable from your guests' browsers, because plex.tv redirects them back to it after sign-in. Nothing has to be registered in Plex.
- Sharing filters other than `label!=…` (age ratings, `label=` inclusion) are not evaluated; a share with such a filter shows that person no films or series.
- The library counts ("N titles") and the totals on the start page include titles hidden by a filter; no title or poster is shown.
- One Plex server per Foyer instance.

## Development

Node 24 and `npm`.

```bash
git clone https://github.com/nichtlegacy/foyer.git
cd foyer
npm ci
FOYER_DATA=fixtures npm run dev      # http://localhost:3310, generated test data, every visitor is admin
npm run check                        # lint, types, unit tests, build, leak test
```

`FOYER_DATA=fixtures` needs no sources and is ignored in production builds. To develop against real sources, set the variables from `.env.example`; Plex sign-in only works through an address plex.tv can redirect back to, for example the machine's LAN IP and `FOYER_DEV_ORIGINS`, not `127.0.0.1`. See [CONTRIBUTING.md](CONTRIBUTING.md).

```text
src/
├── app/           # pages, route handlers, global CSS (tokens and components)
├── components/    # UI building blocks
├── content/       # guides and help articles per language (MDX)
├── i18n/          # UI text dictionaries per language
├── lib/           # pure logic, no credentials
├── server/        # everything with credentials (server-only): Plex, Tautulli, Seerr, Kuma, sessions
└── proxy.ts       # access gate, CSRF, CSP
docs/              # operator and internal documentation
```

## Documentation

Operator docs: [install and upgrading](docs/install.md), [configuration](docs/configuration.md), [reverse proxy](docs/reverse-proxy.md); release notes in [CHANGELOG.md](CHANGELOG.md). Design and internals are indexed in [docs/README.md](docs/README.md).

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Third-party names and logos are listed in [NOTICE](NOTICE).

## Disclaimer

**Foyer is an unofficial, independent hobby project.** It is not affiliated with, endorsed by, sponsored by, or connected to Plex, Tautulli, Seerr, Uptime Kuma or any device or service vendor it mentions in its guides.

"Plex" and the other names and logos used by Foyer are trademarks of their respective owners and are used here only to identify the services and devices Foyer works with.
