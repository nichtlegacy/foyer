# Contributing

Issues and pull requests are welcome. For anything larger than a fix, open an issue first so the direction can be agreed before you invest time.

## Setup

Node 24 and `npm`.

```bash
git clone https://github.com/nichtlegacy/foyer.git
cd foyer
npm ci
FOYER_DATA=fixtures npm run dev      # http://localhost:3310
```

`FOYER_DATA=fixtures` runs Foyer on generated test data without any Plex, Tautulli, Seerr or Uptime Kuma, and makes every visitor an admin. It only works outside production. To develop against real sources, set the variables from [`.env.example`](.env.example) (see [docs/configuration.md](docs/configuration.md)). Plex sign-in only works through an address that plex.tv can redirect back to, so use the machine's LAN address as `FOYER_PUBLIC_URL` and list it in `FOYER_DEV_ORIGINS`, not `127.0.0.1`.

## Before you open a pull request

```bash
npm run check        # lint, types, unit tests, build, leak test
```

The same command runs in CI. The leak test builds the app against mock sources and searches HTML, RSC payloads, the client bundle and response headers for credentials, so it takes a while and needs some memory.

## Rules that are easy to miss

- **Access control.** Foyer is closed by default: every page, image and static file needs a valid session. A new public route has to be added deliberately to the allowlist in `src/proxy.ts` and described in `docs/security-design.md`.
- **Secrets stay server-side.** Anything with credentials lives in `src/server/` (`server-only`). Plex and Tautulli images only go through the image proxy.
- **No instance specifics.** Names, domains, library IDs and services come from configuration, never from code, texts or docs. `src/instanzfrei.test.ts` guards against the common cases. Use `example.com` for domains.
- **No real data** in test data, screenshots or docs: no real titles, posters, users, server IDs or IPs.
- **Interface language is German.** All visible text, guides and help articles are written in German: UI strings in `src/i18n/de.ts`, content in `src/content/de/`, content rules in [docs/content.md](docs/content.md). Adding a language is described in [docs/translations.md](docs/translations.md). Code comments and commit messages in this repository are German; match that in code you touch. All repository documents (README, `docs/`, `DESIGN.md`, `AGENTS.md`) are English.
- **Design.** [`DESIGN.md`](DESIGN.md) is binding for any UI change: tokens instead of hex values, existing components instead of new variants, and its "never" list. If a rule changes, change `DESIGN.md` in the same commit.
- **Tests.** Logic in `src/lib/` and `src/server/` comes with a Vitest test next to it.

## Compatibility

Operators update with their own data, so an update must not need manual work unless the changelog says so ([docs/install.md](docs/install.md#what-stays-compatible) is the promise to them).

- **Migrations are only appended.** The schema version is the number of entries in `MIGRATIONEN` (`src/server/nutzer.ts`, `PRAGMA user_version`). Never change or reorder an existing entry. Before a migration touches an existing database, Foyer writes `<file>.schema-<old>.bak`; without that backup it does not migrate.
- **A new format of a stored section needs a migration** that rewrites the stored rows (`einstellungen`), not code that reads both forms forever. The upgrade test below must stay green.
- **Frozen states are never changed.** `src/server/upgrade/<version>/` holds `stand.sql` (SQL dump with invented data: users with onboarding progress and devices, one valid row per section in `ABSCHNITTE`, one reset row), `foyer.yaml` (the example file of that version with every key of the schema set), `soll.json` (what the code of that version read from them: the instance from `foyer.yaml`, the effective instance with the stored sections, and each user's onboarding state) and `umgebung.txt` (names of the required environment variables). `src/server/upgrade/upgrade.test.ts` starts the current code from every state: migration runs, users and onboarding progress stay readable, every stored row is valid, `foyer.yaml` loads and that version's variables still satisfy the start check. It also compares the current code's values with `soll.json`: every frozen value must come back unchanged (a step or device that no longer exists may be dropped, never invented), new keys with a default are fine. The test also fails if an active stored row of a section the current code does not know is left after the migration (a renamed section needs a migration; the reset row of a former section is fine). So a migration that silently changes a stored value that stays valid fails the test too. If the test fails, the update would break for operators: fix the code or add a migration, do not touch the state.
- **Create the state when you release.** On the commit that gets the tag `v<version>` run `npm run upgrade:freeze -- <version>` (add `--replace` to re-create a state that was frozen earlier on the same version) and commit the four files. From the tag on they are immutable. Freezing aborts and lists the missing paths if the frozen `foyer.yaml` does not set every key of the YAML schema (derived from the zod schema in `src/server/instanz.ts`, lists need one entry with all keys) or the stored section values do not set every key of their section schema, and likewise if a value of a fixed set (every hint place, every library feature, every "recently added" mode) is used nowhere: a key that is not in the state could be renamed without the test noticing. A new key in the schema therefore has to be set in `alleOptionalen()` or `ABSCHNITT_WERTE` in `freeze.test.ts` (or in `foyer.example.yaml`) before the next state can be frozen. The release workflow checks that the tag equals the version in `package.json`.
- **Renames only with an alias and a warning.** A key in `foyer.yaml` or an environment variable is never removed or renamed directly: the old name keeps working for at least one more minor version and logs a warning at start. Add the alias mechanism with the first rename; none exists yet.
- **New keys keep the previous behaviour by default.** A new option must not change what guests see until the operator sets it. Whatever needs manual work goes into the changelog under *Upgrade notes* of that version.

## Commits and pull requests

Keep a pull request to one change. Describe what changed and why, and mention anything you could not test. By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).

## Security

Please do not report vulnerabilities in public issues. How to report them privately is described in [SECURITY.md](SECURITY.md).
