# Architecture

Requirements for images, data, sign-in and security. Where the code differs, the code wins and this file is updated with it.

Names in quotation marks are the German interface texts.

## Images

Tautulli (`pms_image_proxy`) and Plex (`X-Plex-Token`) carry their key in the image URL. The browser therefore never gets a Plex or Tautulli URL.

- Route `/img/<ratingKey>/<poster|art>?w=<width>`. The browser names an ID, not a path. The server resolves the path from the cached library state.
- An image is served only if the object is in a shared library (shares from plex.tv, not from the cookie) and the share's content filter does not hide it ([security-design.md](security-design.md) → Content filter). Otherwise 404. Signed out there are no images, not even backdrops.
- Fetched directly from Plex via `/photo/:/transcode`, token only in the header. Not via Tautulli: its image cache shows the old poster for up to 30 days after a poster change (for example through overlays).
- Widths only from 150, 300, 600, 1280, 1920. Only `image/*`, at most 2 MB, timeout 10 s, `x-content-type-options: nosniff`, `content-security-policy: default-src 'none'; sandbox`.
- File cache in the volume, keyed by ratingKey, kind, width and the timestamp in the Plex image path. A new poster produces a new entry. Budget `FOYER_CACHE_MAX_MB` (default 1024): above it, the oldest files are deleted until 80 % is reached.
- Browser: images with a session are `private, no-cache` with an ETag. The browser asks on every reuse, the server checks the permission and mostly answers 304. That way no foreign image comes from the cache after an account switch in the same browser. Public backdrops no longer exist. Failures are `no-store`.

## Data and caching

- All requests to Plex, Tautulli, Uptime Kuma and Seerr happen on the server only (`server-only`), with a timeout and a zod-validated response.
- Libraries: one central source (`src/server/bibliotheken.ts`). Plex provides ID, title and kind (`/library/sections`, 1 h, like the other Plex data); `bibliotheken` in foyer.yaml adds to it through the exact Plex title (`src/lib/bibliotheken.ts`): texts, resolution, `standard`, `karussell`, `merkmale`, `ausblenden`. Without an entry the Plex default applies (carousel for films and series, not default, no characteristics, nothing hidden); entries without a matching Plex library are ignored and named once in the log with their position (never with values). Order: first the libraries in the order of the YAML entries, then the rest in Plex order. The source supplies metadata only; what is visible is still only what is in `session.libs` and not hidden (`sichtbare`). If Plex is unreachable and there is no cached state, nothing is visible. There are no fixed library IDs in the code: icons by kind and characteristic, anime via the `anime` characteristic, search and MDX via characteristics and names.
- Configuration: `instanz()` (`src/server/instanz.ts`) is the only place that reads it, and it is synchronous. It starts from `foyer.yaml` and lays the sections the owner saved in the web interface (SQLite table `einstellungen`) over it, section by section, then checks the merged result with the full schema. On every call it reads only a cheap revision sum from the database and parses again only when that sum changed. The state hangs per bundle (like the cache, see below), but the database is shared, so a change applies to the next request in every bundle. A damaged stored section fails closed (all libraries or all collections hidden); an unreadable database makes `instanz()` throw. See [configuration.md](configuration.md#settings-in-the-web-interface) and [security-design.md](security-design.md#settings-write-path).
- In-memory cache, no database. Retention times: collections 1 h, recently added 5 min, status 60 s, devices per user 10 min, `shared_servers` 1 h. When the maximum number of entries is reached, the entry that has gone unused the longest is evicted (LRU), no longer the oldest one.
- Expired data is delivered immediately and refreshed in the background. Concurrent requests share one fetch.
- The cache hangs on `globalThis` (`cache.ts`): Next.js bundles pages, route handlers and `instrumentation.ts` separately, so a module singleton would be a separate memory per bundle (every source would be queried several times).
- Warm-up (`instrumentation.ts` → `server/aufwaermen.ts`): at start and every 2 minutes afterwards, the data the pages share (shares, status, libraries, new, collections, popular, figures, admin including series sizes, and the server statistics for 30 and 365 days) run through the same functions as the pages, once for each combination of libraries and content filter in the shares (at most 12). It only queries what has expired (same retention times); so no visitor pays the cold-start time, and after a pause no stale state is served. Start-up takes about 11 s because of this (half of it series sizes from Plex), slightly more with the server statistics. The server statistics are warmed through their raw sources and the Plex metadata of the top titles only (no personal output). Personal data (devices, own statistics) is still not pre-warmed. Off with `FOYER_DATA=fixtures` and without configuration.
- If a source fails: the last state with a time stamp, or an error notice, never a silent "no data". Loading, error and a real zero stay distinguishable.

## Loading and performance

- Guides, FAQ and explainer pages are compiled from MDX at build time. Every page is rendered per request because the CSP needs a nonce (Next.js: a nonce forces dynamic rendering). With the typical number of users of a shared server this is not critical. The site is dark only, there is no switch.
- Signed in, the page shell arrives immediately and personal sections stream in parallel through Suspense. Placeholders in the fixed poster format, no layout shift. Every `Suspense` has a placeholder of the height of the real thing (`null` only for sections that can also be absent); onboarding has `loading.tsx` because its page waits for the devices. Images that load after the placeholder fade in (`bild-ein.tsx`).
- Images and marks from `public/` (guides, help, brands, onboarding, app icons) go through the session gate. Content images come with `private, no-cache` (`next.config.ts`) so that the browser has to authorise again after signing out. The pages themselves stay `no-store`.
- Hero image preloaded (`fetchpriority="high"`) with `srcset`. Posters `loading="lazy"`.
- No third-party servers at runtime: fonts self-hosted through `next/font`, icons bundled (`lucide-react`).
- Server components by default. Client code only for tabs, menu and login polling.
- HTML and RSC of all content pages are `no-store`; there is no public content page.

## Sign-in and session

- Plex PIN OAuth: the browser creates the PIN at plex.tv (so that Plex shows the person's address there, not the server's), the server checks it and polls it. The user's Plex token is used exactly once (identity, resources with the server's machineIdentifier (`PLEX_MACHINE_ID`)) and then discarded.
- Shared library IDs come from `shared_servers` through the admin token.
- Cookie signed, `HttpOnly`, `Secure`, `SameSite=Lax`, content: Plex ID, name, library IDs, issue time. The server reconciles the shares with `shared_servers` hourly, so a revoked share takes effect after an hour at the latest. If the last successful reconciliation is older than 6 hours (plex.tv unreachable for a longer time) or is missing after a restart, nobody counts as signed in. The libraries in the cookie never bridge that.
- Owner = admin.
- Session 30 days from login without silent renewal; "Auf allen Geräten abmelden" (sign out on all devices) in the account menu invalidates older sessions of a person (time stored in SQLite). Sign-in on a phone and in in-app browsers happens in the same window, `/login/fertig` completes it. Details, visibility per role and manual checks: [security-design.md](security-design.md).

## Security

- The whole of Foyer requires a valid session. Only `/login`, `/login/fertig`, login APIs, health and neutral app assets are public; the complete allowlist is in [security-design.md](security-design.md).
- Node proxy on every request: cookie signature/expiry, then the full share/revocation check with `pruefeCookie`. This also prevents RSC leaks during parallel rendering and protects `public/`. The layout additionally checks with `getSession`, and without a session renders only login content and no search index. No secret means closed.

- CSRF: origin check for all non-GET requests (`src/proxy.ts`).
- Headers: CSP with nonce, `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`. Foyer does not send HSTS (it only sees HTTP); the reverse proxy sets it ([reverse-proxy.md](reverse-proxy.md)).
- Rate limiting for login and image proxy per IP. The IP is the n-th entry from the right in `X-Forwarded-For` (`FOYER_TRUSTED_PROXIES`, default 1); the header counts only if Foyer is reachable exclusively through its own reverse proxy ([security-design.md](security-design.md) → Rate limiting).
- Secrets only from the environment. Never in URLs, logs, error messages or the client bundle.
- "In Plex ansehen" (watch in Plex) opens the title directly in Plex Web at `plexWebUrl` from `foyer.yaml` (default app.plex.tv; server ID and key, without a token). All links to Plex go to this address (`src/lib/plex-links.ts`); sign-in goes through plex.tv.

## Tests

- Image proxy: foreign library, unknown ID, disallowed width → 404.
- A tampered or expired cookie is rejected.
- No token value in the rendered HTML or client bundle.
- Playwright run on desktop and phone.
