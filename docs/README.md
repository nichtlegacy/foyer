# Documentation

## Operating Foyer

| Page | Contents |
|---|---|
| [install.md](install.md) | Requirements, Docker Compose, volumes, health check, updates, troubleshooting |
| [configuration.md](configuration.md) | Every environment variable and every `foyer.yaml` key, with defaults; the settings page and how it overrides `foyer.yaml` |
| [reverse-proxy.md](reverse-proxy.md) | Caddy and nginx, HTTPS and HSTS, `X-Forwarded-For` and `FOYER_TRUSTED_PROXIES`, the host for Server Actions, Plex sign-in redirect |
| [../SECURITY.md](../SECURITY.md) | Reporting a vulnerability, threat model, operator duties, known limits |

## Design and internals

Working documents for people who change Foyer. The interface itself is German; the interface texts these documents quote are left in German.

| Page | Contents |
|---|---|
| [security-design.md](security-design.md) | Roles, visibility per page, access gate, sign-in, sessions, the settings write path, secrets, tests, manual checks |
| [architecture.md](architecture.md) | Images, data and caching, loading, sign-in and session, security |
| [pages.md](pages.md) | Pages and navigation |
| [onboarding.md](onboarding.md) | The onboarding flow and its storage |
| [statistics.md](statistics.md) | Statistics pages and their Tautulli sources |
| [content.md](content.md) | Contract for guides and help articles |
| [translations.md](translations.md) | Adding an interface language |
| [../DESIGN.md](../DESIGN.md) | Design rules for the interface |
| [../AGENTS.md](../AGENTS.md) | Instructions for coding agents and contributors |

## Website

The landing page at <https://foyer.nichtlegacy.com> is a static page in [`landing/`](../landing) (plain HTML, CSS and a little JavaScript, no framework). `scripts/build-pages.sh` assembles it into `_site/`, taking its screenshots from `docs/screenshots/` (every page as desktop and `-mobil`; `node scripts/screenshots.mjs` regenerates them from the dev server with test data, `FOYER_DATA=fixtures npm run dev`); `scripts/build-pages.sh --serve` also serves it on port 8000 for a local look. The workflow `.github/workflows/pages.yml` publishes it to GitHub Pages after CI succeeded on `main`.
