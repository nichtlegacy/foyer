# Security policy

## Reporting a vulnerability

Please report vulnerabilities **privately** through GitHub: open the **Security** tab of this repository and choose **Report a vulnerability** (private vulnerability reporting). Do not open a public issue or pull request for it, and do not post details elsewhere before a fix is out.

Include what you did, what you expected and what happened, and the Foyer version (image tag or commit). Never send real tokens, session cookies or data of other people. You get an answer within **7 days**. Fixes go into a new release; reporters are credited in the release notes unless they prefer not to be.

Only the **latest release** is supported. Older versions get no fixes; update first.

## Threat model

Foyer sits between guests and an operator's Plex, Tautulli and, optionally, Seerr and Uptime Kuma.

- **Anonymous visitors** must see nothing but the sign-in page. Every other page, image, file, API and RSC or prefetch response needs a valid session.
- **Signed-in people** must never see more than Plex shows them, and never what the operator hides. Libraries that are not shared with them, titles that their share filter hides and libraries marked `ausblenden` in `foyer.yaml` must not show up in any form (page, poster, search, API, now playing), apart from the summed counts listed under known limits. Names of other people, device names and player IP addresses are never shown to guests; the owner's admin view is the only place for them.
- **A deviation from this is a security vulnerability** and worth a report, even if it only leaks a title.
- **Trusted:** Plex, plex.tv, Tautulli, Seerr, Uptime Kuma and the operator's `foyer.yaml` and environment. Foyer only reads from them and does not defend against a malicious or compromised one.
- **Not covered:** the host, Docker, the reverse proxy and the network around Foyer, and attacks that need the operator's secrets.

How access is checked, per role and per page, is described in [docs/security-design.md](docs/security-design.md). An automated leak test (`npm run test:leak`) runs against the real build and checks the roles anonymous, restricted and owner against mock sources.

## What operators have to do

Foyer is only as safe as its deployment ([docs/install.md](docs/install.md), [docs/reverse-proxy.md](docs/reverse-proxy.md)):

- **HTTPS and HSTS at the reverse proxy.** Sessions use `Secure` cookies, and Foyer sets no HSTS itself.
- **Plain HTTP only on a trusted network.** `FOYER_ALLOW_HTTP=true` lets Foyer run with an `http://` `FOYER_PUBLIC_URL` and drops the `Secure` flag of the session cookie; Foyer warns at every start. The cookie then travels in clear text, so anyone who can read the traffic can take over a session for up to 30 days. Never use it on a Foyer that is reachable from the internet. It is off by default.
- **Make the port reachable only by the proxy.** The Compose file binds `127.0.0.1:3310`; keep it that way, since Docker's published ports bypass host firewalls.
- **Get `X-Forwarded-For` and `FOYER_TRUSTED_PROXIES` right.** The rate limits use the n-th entry from the right of that header. A wrong value makes everyone share one limit or lets visitors pick their own.
- **Use a strong `FOYER_SESSION_SECRET`** (at least 32 characters, `openssl rand -base64 48`), keep it and the other secrets out of the repository, and rotate it if it leaks (changing it signs everyone out).
- **Never run `FOYER_DATA=fixtures` in public.** It makes every visitor an admin. Foyer ignores it in production (the image), but do not rely on that.
- **Know what the settings page lets the owner change.** The owner (and only the owner, checked against the Plex shares on every action) can change display options in the web interface: name, accent colour, notes, which libraries and collections Foyer shows, and their order, and whether "Now playing" is shown and whether it shows every running stream to every signed-in person (`live.alleStreams`, off by default: titles from libraries not shared with them become visible). Those are saved in the data volume and replace the same sections of `foyer.yaml`. Hiding is presentation only; access is still decided by the shares in Plex. Credentials and addresses cannot be changed there. `FOYER_SETTINGS_UI=false` turns the page read-only (saved settings keep applying). Details: [docs/security-design.md](docs/security-design.md#settings-write-path).
- **Keep the data volume writable and backed up.** If the SQLite database cannot be opened or written, Foyer exits at start in production (it could not check "Sign out everywhere").
- **Update.** Only the latest release gets fixes.

## Verifying images

The GitHub release workflow signs the multi-platform image digest with Sigstore using GitHub Actions OIDC. The image index also includes BuildKit provenance and a software bill of materials (SBOM).

Use Cosign and substitute the release tag and published image digest:

```sh
tag=v0.1.0
digest='sha256:<published-digest>'
cosign verify \
  --certificate-identity "https://github.com/nichtlegacy/foyer/.github/workflows/release.yml@refs/tags/${tag}" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  "ghcr.io/nichtlegacy/foyer@${digest}"
```

## Known limits

These are known and accepted; they are not reports unless you find something worse:

- **Revoking a share takes up to one hour** to take effect (shares are re-read from plex.tv hourly; after an outage longer than six hours nobody counts as signed in). **Labels** of share filters apply with up to about 10 minutes delay.
- **Plex PIN sign-in can be abused for phishing:** an attacker can start a sign-in and lure someone into confirming that PIN at plex.tv, and the attacker's browser then holds a Foyer session as that person. Foyer cannot tell the difference; the confirmation page is Plex's.
- **`live.alleStreams: true`** shows every signed-in person every running title, including those from libraries not shared with them (never names or devices). It is off by default.
- **Sums of libraries** ("N titles", "new in 7 days", the totals on the start page) come from Tautulli and Plex and may count titles that a filter or `ausblenden` hides. No title or poster appears.
- **Rate limits live in memory per container.** They reset on restart and are not shared between several instances.
- **A hidden library that is renamed in Plex becomes visible again**, because `foyer.yaml` matches libraries by title. Update `foyer.yaml` when you rename a library.
- **Share filters other than `label!=…`** are not evaluated; Foyer then hides all films or series of that kind from that person (fail closed).
