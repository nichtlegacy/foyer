# Install

Foyer runs as one container, built from this repository and published as `ghcr.io/nichtlegacy/foyer`. This page covers Docker Compose, the volumes, updates and the health check. Variables and `foyer.yaml` are in [configuration.md](configuration.md), the reverse proxy in [reverse-proxy.md](reverse-proxy.md).

## Requirements

| | |
|---|---|
| Plex Media Server | Required. Foyer needs the server's address and the owner's token. |
| Tautulli | Required. Foyer reads history and statistics from it (API key, read-only use). |
| Seerr | Optional. Needs its address and an API key. Foyer only reads. |
| Uptime Kuma | Optional. A public status page, plus the monitor IDs in `foyer.yaml`. |
| Reverse proxy with HTTPS | Required unless you opt into plain HTTP for a trusted network ([below](#plain-http-on-a-trusted-network)): sessions use `Secure` cookies and Plex sign-in redirects back to your public address. |
| Docker with Compose | The image is built for `linux/amd64` and `linux/arm64`. |

The Plex token is the owner's token (`X-Plex-Token`). To find it, follow Plex's article [Finding an authentication token / X-Plex-Token](https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/) while signed in as the server owner (a token of a shared, non-owner account does not work). It stays on the server and is only sent to Plex. Foyer has no write access to Plex, Tautulli or Seerr; it only reads. Nothing has to be registered in Plex for the sign-in; see [Known limitations](#known-limitations).

## Docker Compose

```bash
mkdir foyer && cd foyer
curl -fsSLO https://raw.githubusercontent.com/nichtlegacy/foyer/main/compose.yaml
curl -fsSL  https://raw.githubusercontent.com/nichtlegacy/foyer/main/.env.example -o .env
curl -fsSL  https://raw.githubusercontent.com/nichtlegacy/foyer/main/foyer.example.yaml --create-dirs -o config/foyer.yaml
```

The container runs as the unprivileged user `node` (uid 1000). The database and the image cache live in Docker named volumes (`foyer-data`, `foyer-cache`), which Docker creates with the right owner on first start, so there is nothing to `mkdir` or `chown`. Only `config/` is a bind mount, and it is read-only.

1. Edit `.env`. The required values are `PLEX_URL`, `PLEX_TOKEN`, `TAUTULLI_URL`, `TAUTULLI_KEY`, `FOYER_SESSION_SECRET` and `FOYER_PUBLIC_URL`. Generate the session secret with `openssl rand -base64 48`. Empty values count as unset, so unused optional lines can stay. See [configuration.md](configuration.md#environment-variables).
2. Edit `config/foyer.yaml`. Every key is optional, and without the file the defaults apply. See [configuration.md](configuration.md#foyeryaml).
3. Start:

```bash
docker compose up -d
docker compose logs -f foyer
```

**Foyer checks its configuration when it starts and refuses to run with a broken one.** If a required variable is missing or invalid, `foyer.yaml` is invalid, or the database cannot be opened, it prints the reason and exits with a non-zero code. The message is in the container log, not in the browser:

```bash
docker compose logs foyer
```

```text
[config] Missing or invalid environment variables: PLEX_TOKEN, FOYER_SESSION_SECRET
[config] Foyer cannot start with this configuration. Fix the settings named above and restart (see docs/install.md, Troubleshooting).
```

The messages name only variables and `foyer.yaml` paths, never values. Because of `restart: unless-stopped`, Docker keeps restarting the container, so `docker compose ps` shows `Restarting` until you fix the setting and run `docker compose up -d` (needed after every change of `.env`; changes to `foyer.yaml` also need a restart). A healthy start logs the `[start]` version line and, after an update that migrated the database, one `[sqlite] Backed up …` line; no other `[config]`, `[sqlite]` or `[security]` lines apart from a few `[foyer.yaml]` hints, for example that `seerr.url` is missing.

Check it:

```bash
docker compose ps                                  # STATUS: Up … (healthy)
curl -s http://127.0.0.1:3310/api/health           # {"status":"ok"}
```

### What the Compose file does

`compose.yaml` in the repository is the reference. It is deliberately hardened:

| Setting | Effect |
|---|---|
| `image: ghcr.io/nichtlegacy/foyer:latest` | Pull the latest release. Pin a version (`:0.1.0`, or `:0.1` for patch updates only) if you prefer controlled updates. |
| `env_file: .env` | All credentials and public settings from `.env`. |
| `read_only: true` + `tmpfs` | Read-only root file system. Writable: the volumes `/app/data` and `/app/cache`, plus `/app/.next/cache` and `/tmp` (both tmpfs). |
| `cap_drop: [ALL]`, `no-new-privileges` | No capabilities, no privilege escalation. |
| `mem_limit: 1g`, `pids_limit: 256` | Bounds for memory and processes. |
| `ports: "127.0.0.1:3310:3000"` | Reachable from the host only, so only a reverse proxy on the same host can reach Foyer. Change the left part if your proxy runs elsewhere, and then keep the port closed to everything but the proxy. |
| `TZ: Europe/Berlin` | Time zone of the container's logs. It does **not** affect the interface: times and day boundaries use `FOYER_TIMEZONE`. |
| logging | `json-file`, 10 MB × 5 files. |

The container listens on port 3000 inside (`PORT`, `HOSTNAME=0.0.0.0`); the Compose file publishes it as 3310.

### Volumes

| Mount | Purpose | Back up? |
|---|---|---|
| `foyer-data` → `/app/data` | SQLite file `guide.db`: per person Plex ID, display name, login times, onboarding progress and chosen devices, the "sign out everywhere" time, and the settings the owner saved in the web interface. No tokens, no email addresses. | Yes, it is small. Losing it resets onboarding progress, "sign out everywhere" and the settings saved in the web interface (`foyer.yaml` applies again). |
| `foyer-cache` → `/app/cache` | Image cache for posters. Limited by `FOYER_CACHE_MAX_MB` (default 1024); the oldest files are deleted above the limit. | No, it refills. |
| `./config` → `/app/config` (read-only) | `foyer.yaml`. Mounted as a directory, so the file is `./config/foyer.yaml`. | Yes. |

The two named volumes are managed by Docker and are not in your project folder. Compose prefixes their names with the project name (the folder name, so `foyer_foyer-data` in the example above; `docker volume ls` shows them), and Docker keeps their content under `/var/lib/docker/volumes/<name>/_data`. A named volume starts with the owner of the image directory (`node`), which is why Foyer can write to it. A bind mount such as `./data:/app/data` would be created by Docker as `root` and Foyer could not open its database; if you prefer one, create the folder first and `sudo chown 1000:1000` it.

Besides the automatic copy before a migration ([Upgrading](#upgrading)), back up the database with Foyer stopped, so the SQLite file is consistent:

```bash
docker compose stop foyer
docker run --rm -v foyer_foyer-data:/data:ro -v "$PWD":/backup debian:bookworm-slim tar czf /backup/foyer-data.tgz -C /data .
docker compose start foyer
```

To restore, stop Foyer and extract the archive into the volume the same way (`tar xzf … -C /data`, without `:ro`). `docker compose down` keeps the volumes; `docker compose down -v` deletes them.

The image presets `FOYER_DB_PATH=/app/data/guide.db`, `FOYER_CACHE_DIR=/app/cache` and `FOYER_CONFIG=/app/config/foyer.yaml`. Do not set these in `.env` unless you also change the mounts.

## Unraid

[`deploy/unraid/foyer.xml`](../deploy/unraid/foyer.xml) is a Docker template for Unraid with every variable described and the secrets masked. Until it is listed in Community Applications, copy it to `/boot/config/plugins/dockerMan/templates-user/foyer.xml` on the Unraid flash drive (or download it from the repository there), then choose **Docker → Add Container → Foyer** and fill in the required fields (`PLEX_URL`, `PLEX_TOKEN`, `TAUTULLI_URL`, `TAUTULLI_KEY`, `FOYER_SESSION_SECRET`, `FOYER_PUBLIC_URL`).

- The template runs the container as `99:100` (`nobody:users`, the owner of Unraid's appdata) and mounts `/app/data`, `/app/cache` and `/app/config` under `/mnt/user/appdata/foyer/`, so nothing needs a `chown`. As in the Compose file, `.next/cache` and `/tmp` are tmpfs, all capabilities are dropped and privilege escalation is off.
- Put `foyer.yaml` (template: [`foyer.example.yaml`](../foyer.example.yaml)) into `/mnt/user/appdata/foyer/config/`. Without it the defaults apply. Changes need a container restart.
- Guests must reach Foyer through your reverse proxy over HTTPS, see [reverse-proxy.md](reverse-proxy.md), and **Foyer must be opened under the address in `FOYER_PUBLIC_URL`**: Plex sends people back to exactly that address, and requests from another origin are rejected. The WebUI button opens the plain container port (default 3310), so sign-in through it works only if `FOYER_PUBLIC_URL` points at that same host and port. Set `FOYER_TRUSTED_PROXIES=1` behind a reverse proxy (the template's default) and `0` without one.
- For a LAN without HTTPS, set `FOYER_ALLOW_HTTP` to `true` and `FOYER_PUBLIC_URL` to `http://<unraid-ip>:3310`, with the risk described in [Plain HTTP on a trusted network](#plain-http-on-a-trusted-network).
- If Foyer logs a `[sqlite]` or `EACCES` error, the folders under `/mnt/user/appdata/foyer/` are probably owned by `root` (Docker creates missing folders that way). Fix it with `chown -R 99:100 /mnt/user/appdata/foyer`.

## Health check

The image has a built-in health check. It requests `/api/health` from inside the container every 60 seconds (5 s timeout, 20 s start period, 3 retries). The endpoint returns `{"status":"ok"}` and touches no configuration or source, so it reports that the process answers, not that Plex or Tautulli are reachable. Source outages show up in the interface instead (the admin view lists them).

`/api/health` is public by design. It is a good target for an Uptime Kuma HTTP monitor.

## Plain HTTP on a trusted network

By default Foyer requires an `https://` `FOYER_PUBLIC_URL` in production (`localhost`, `127.0.0.1` and `[::1]` excepted) and sends its session cookie with the `Secure` flag. If you run Foyer only inside your LAN without a certificate, set in `.env`:

```bash
FOYER_ALLOW_HTTP=true
FOYER_PUBLIC_URL=http://192.168.1.10:3310
FOYER_TRUSTED_PROXIES=0
```

`FOYER_TRUSTED_PROXIES=0` is right when no reverse proxy sits in front of Foyer: the rate limit then ignores `X-Forwarded-For`, which a client could otherwise forge. And because the Compose file publishes the port on `127.0.0.1` only, change the binding in `compose.yaml` so other devices in your LAN can reach it, to the host's LAN address or to all interfaces:

```yaml
    ports:
      - "192.168.1.10:3310:3000"   # LAN address of the host; or "3310:3000" for all interfaces
```

Keep the port closed to the internet (firewall, no port forwarding).

With `FOYER_ALLOW_HTTP=true` an `http://` address on any host is accepted, and **the session cookie loses the `Secure` flag** (a browser would otherwise discard it over HTTP). Foyer prints a `[security]` warning at every start. The risk: the session cookie, and everything else, travels **unencrypted**, so anyone who can read the traffic in your network (another device, a compromised router, shared Wi-Fi) can copy the cookie and act as that person for up to 30 days, until you or they use "Sign out everywhere". Use it only on a network you trust and never expose the port to the internet. Behind an `https://` address the flag has no effect: the cookie stays `Secure`.

Plex sends the guest's browser back to `FOYER_PUBLIC_URL` after sign-in, so the address has to be one their browser can open (the LAN IP or a local DNS name, not `127.0.0.1`). The default stays HTTPS: do not set this on a server that guests reach over the internet.

## Upgrading

```bash
docker compose pull
docker compose up -d
```

1. **Pin the image tag** if you want controlled updates: `image: ghcr.io/nichtlegacy/foyer:0.1.0` (exact), `:0.1` (patch releases only) or `:latest` (every release). Releases are published to GHCR when a `v*` tag is pushed, as `X.Y.Z`, `X.Y` and `latest`.
2. **Read [CHANGELOG.md](../CHANGELOG.md)** before updating, in particular the *Upgrade notes* of every version you skip over. Versions may be skipped (`0.1` → `0.4` is fine): the database migrations are cumulative and run in order.
3. **Back up `config/foyer.yaml`** and, if you like, the `foyer-data` volume (see [Volumes](#volumes)). Foyer also protects the database itself, see below.
4. **Check the log** after the update (`docker compose logs foyer`). The first line is `[start] Foyer <version>, database schema <n>`. If a setting is missing or invalid, Foyer names it and exits, see [Troubleshooting](#troubleshooting). The same version and schema are shown to the server owner on the settings page (card "Anbindung"); they are deliberately not part of `/api/health`.

### Automatic backup before a migration

Before Foyer migrates an existing database to a newer schema, it writes a consistent copy next to it: `/app/data/guide.db.schema-<old>.bak` in the container, so in the `foyer-data` volume (`<old>` is the schema the database had before, for example `guide.db.schema-2.bak`). The log says `[sqlite] Backed up the database before migrating it from schema 2 to 3: …`. A new, empty database needs no backup. An existing backup is never overwritten: if the content of the database has changed since (you went back to the older version, kept using it and update again), Foyer adds another copy with the time in its name (`guide.db.schema-2.<time>.bak`). A backup gets the same file permissions as the database. If the backup cannot be written (disk full, no write permission), Foyer **does not migrate** and exits with `[sqlite] The automatic backup before the database migration failed …`; fix the volume and start again. The backups are not deleted automatically; remove old ones when you no longer need them.

An older Foyer refuses to open a database that a newer one has migrated (`[sqlite] The user database cannot be opened …`), so going back to an older version needs the backup:

1. Stop the container: `docker compose stop foyer`.
2. Copy the backup over the database inside the volume, for example (adjust the volume name and the schema number):
   ```bash
   docker run --rm -v foyer_foyer-data:/data debian:bookworm-slim sh -c 'rm -f /data/guide.db-wal /data/guide.db-shm && cp /data/guide.db.schema-2.bak /data/guide.db && chown 1000:1000 /data/guide.db'
   ```
3. Set the old image tag in `compose.yaml` (for example `ghcr.io/nichtlegacy/foyer:0.1.0`) and run `docker compose up -d`.

Everything saved after the update (logins, onboarding progress, settings saved in the web interface) is lost with that, because the copy is from before the migration.

### What stays compatible

- **Keys and variables are not removed or renamed abruptly.** A key in `foyer.yaml` or an environment variable is never removed or renamed without a transition: the old name keeps working for at least one more minor version and logs a warning at start that names it and its replacement. Only then is it removed, and the changelog says so.
- **New features do not change what guests see on their own.** A new option defaults to the previous behaviour; you opt in.
- **Anything that needs manual work is in the changelog** under *Upgrade notes* of that version (a new required variable, a changed default you must decide on, a removed option after its transition). If a release has no such section, updating is `pull` and `up -d`.
- **Stored data is migrated, not discarded.** Unknown stored sections and onboarding steps are ignored, and a changed format of a stored section is rewritten by a migration.

Versions follow [SemVer](https://semver.org). The promises above hold from 0.1 on; while Foyer is `0.x`, a minor version (`0.1` → `0.2`) can still change behaviour or remove an option after its transition, each time marked as *Breaking* in the changelog. Patch versions (`0.1.0` → `0.1.1`) only fix things. From `1.0` on, breaking changes need a new major version.

## Without Docker

Possible, but not the documented path: Foyer is a Next.js 16 app on Node 24 built with `output: "standalone"` (`npm ci`, `npm run build`; the image runs `node server.js` from `.next/standalone` on port 3000) and reads the same environment variables and `foyer.yaml` (default `./foyer.yaml`, `FOYER_CONFIG` to change it). Run it as an unprivileged user behind a reverse proxy.

## Known limitations

- **Plex Home managed users** (users without their own plex.tv account) cannot sign in: Foyer's sign-in is the Plex PIN flow, which needs a plex.tv account. Give the person their own account and share the server with it.
- **`PLEX_TOKEN` must be the owner's token.** Only the owner sees the server's shares, and Foyer uses them to decide who may sign in. A token of a shared (non-owner) account does not work.
- **`FOYER_PUBLIC_URL` must be reachable from the guests' browsers.** After sign-in, plex.tv redirects the browser back to `<FOYER_PUBLIC_URL>/login/fertig`, so an internal-only address works only for guests on that network. The host in the browser's address bar must be the same as in `FOYER_PUBLIC_URL`.
- **There is nothing to register in Plex.** No app, redirect address or client ID is configured there; Foyer shows up as the device "Foyer" in the guest's authorised devices.

The full list, including security-related limits, is in the [README](../README.md#known-limitations) and in [SECURITY.md](../SECURITY.md#known-limits).

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Container exits immediately or restarts (`Restarting`) | Foyer refuses to start with a broken configuration. The reason is the last lines of `docker compose logs foyer`. |
| `[config] Missing or invalid environment variables: …` | The listed variables are missing or invalid (names only, never values). With `FOYER_PUBLIC_URL`: it must be an `https://` origin without a path (or `FOYER_ALLOW_HTTP=true` for `http://`). |
| `[config] foyer.yaml invalid: …` | The listed YAML paths are invalid (unknown key, wrong type, duplicate library name). Keys are strict; a typo is an error. |
| `[config] foyer.yaml is not valid YAML (line N)` | Syntax error at that line. |
| `[sqlite] The user database cannot be opened or written …` | `FOYER_DB_PATH` or the data volume is not writable for the container user, or the file was created by a newer Foyer version. With a bind mount, fix the owner: `sudo chown -R 1000:1000 <folder>` (uid 1000 is `node`; on Unraid `chown -R 99:100 /mnt/user/appdata/foyer`, matching the template's `--user 99:100`). |
| `[sqlite] The automatic backup before the database migration failed …` | Foyer could not write the copy it makes before migrating the database, so it did not migrate. Check the free space and the write permission of the data volume, then start again. See [Upgrading](#automatic-backup-before-a-migration). |
| `EACCES` for `/app/data` or `/app/cache` | The volume or folder is not writable for uid 1000 (`node`). Typical cause: a bind mount created by Docker as `root`. Use the named volumes of the Compose file, or `sudo chown 1000:1000` the folder. |
| Sign-in fails or loops | `FOYER_PUBLIC_URL` does not match the address in the browser, or the proxy does not pass the host. See [reverse-proxy.md](reverse-proxy.md#plex-sign-in). |
| "No access" after signing in | The Plex account is not in the server's shares, or the server in `PLEX_URL`/`PLEX_TOKEN` is not the one that was shared. |
| `[settings] Sections saved in the web interface override foyer.yaml: …` | Not an error: the listed sections were saved on the settings page, so `foyer.yaml` is ignored for them. Reset them there to use `foyer.yaml` again ([configuration.md](configuration.md#settings-in-the-web-interface)). |
| `[settings] Stored section "…" is invalid …` | A saved section is damaged. For `bibliotheken` and `sammlungen` everything counts as hidden, and a damaged `live` section turns "Now playing" off, until you reset the section on the settings page. |
| `[foyer.yaml] no matching Plex library, ignored: bibliotheken.N, …` | Not an error: the entries at these positions of `bibliotheken` name no library of your Plex server (the template ships with examples; after a rename in Plex this can also be the list saved on the settings page). Use the exact Plex titles, or delete the entries in `foyer.yaml` or on the settings page ([configuration.md](configuration.md#bibliotheken)). |
| A library is missing for a guest | It is not shared with that person (Foyer shows only shared libraries), or it is hidden with `ausblenden: true`. |
| Seerr or status parts missing | Both settings of the pair must be set; see [configuration.md](configuration.md#optional-services). |
