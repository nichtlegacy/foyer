# Reverse proxy and HTTPS

Foyer speaks plain HTTP and expects a reverse proxy in front of it that terminates HTTPS. This is not optional for a real deployment:

- Sessions use `Secure` cookies in production, so browsers only send them over HTTPS.
- In production `FOYER_PUBLIC_URL` must be an `https://` address (plain `http://` is accepted only for `localhost`, `127.0.0.1` and `[::1]`). Without a certificate, a trusted LAN can opt out with `FOYER_ALLOW_HTTP=true`, which drops the `Secure` flag and sends sessions in clear text; see [install.md](install.md#plain-http-on-a-trusted-network).
- Foyer rate-limits sign-in, PIN polling and image requests per client IP, and takes that IP from `X-Forwarded-For`, counted from the right (see [Client IP and rate limits](#client-ip-and-rate-limits)).
- Foyer does not send `Strict-Transport-Security` itself, because it only ever sees plain HTTP. Set HSTS at the proxy.
- Foyer rejects cross-origin writes by comparing the `Origin` of a request with the origin of `FOYER_PUBLIC_URL`, not with `Host` or `X-Forwarded-Host`. Next.js does its own check for Server Actions (onboarding, settings page) and *does* compare the host, see [Server Actions and the host](#server-actions-and-the-host).

## What the proxy has to do

| Requirement | Why |
|---|---|
| Terminate HTTPS for the public hostname. | `Secure` cookies, Plex sign-in redirect. |
| Forward to the container (`127.0.0.1:3310` in the default Compose file). | |
| Serve Foyer under exactly the origin in `FOYER_PUBLIC_URL` (scheme, host, port). | The origin check for all non-GET requests (sign-in, sign-out, onboarding) compares the browser's `Origin` header with the origin of `FOYER_PUBLIC_URL`. Foyer's own check does not use host headers. If guests open Foyer under another name or scheme than `FOYER_PUBLIC_URL`, these requests fail with 403. |
| Pass the public host on: `Host` unchanged, or the original host in `X-Forwarded-Host` (with the port if it is not 443). | Server Actions, used by onboarding and the settings page, are checked by Next.js itself, which compares the host of the `Origin` with `X-Forwarded-Host` (first entry) or `Host`. See [Server Actions and the host](#server-actions-and-the-host). |
| Append the client address to `X-Forwarded-For` (or set it, replacing what the client sent). Every proxy in front of Foyer does that. | The rate limit takes the n-th entry **from the right**, where n is `FOYER_TRUSTED_PROXIES` (default 1: the last entry, the one your proxy added). Entries a client sends itself end up on the left and are ignored. |
| Send `Strict-Transport-Security`. | Foyer only sees HTTP behind the proxy and sets no HSTS itself; without it a browser may still try plain `http://` first. |
| Be the only way to reach Foyer. | Otherwise anyone can talk to Foyer directly, with any `X-Forwarded-For` they like, and choose their own rate-limit bucket. |

Keep the port binding `127.0.0.1:3310:3000` unless the proxy runs on another host. Docker's published ports bypass host firewalls such as `ufw`, so a binding to `0.0.0.0` exposes Foyer even when the firewall says otherwise. If the proxy is on another machine, publish the port on that private interface only and restrict it to the proxy.

## Caddy

```caddyfile
foyer.example.com {
	reverse_proxy 127.0.0.1:3310
}
```

Caddy obtains the certificate, forwards the original `Host`, and sets `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` itself. By default Caddy does not trust such headers from clients and overwrites them, so `X-Forwarded-For` holds exactly one address, the visitor's, and the default `FOYER_TRUSTED_PROXIES=1` is right. Add HSTS, which Foyer cannot send:

```caddyfile
foyer.example.com {
	header Strict-Transport-Security "max-age=31536000"
	reverse_proxy 127.0.0.1:3310
}
```

`reverse_proxy` passes `Host` unchanged and Caddy sets `X-Forwarded-Host` to the original host including a non-standard port, so Server Actions work without extra lines.

Foyer sets its other security headers itself (Content Security Policy with a nonce, `frame-ancestors 'none'`, `Referrer-Policy`, `X-Robots-Tag: noindex`), so the proxy does not need to.

If another proxy or CDN sits in front of Caddy, Caddy only keeps what it passes on if you tell it which addresses to trust (`servers { trusted_proxies static <ranges> }`). Caddy then appends the CDN's address to the header, so the visitor is the second entry from the right: set `FOYER_TRUSTED_PROXIES=2`. Check what arrives, see below.

## nginx

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name foyer.example.com;

    ssl_certificate     /etc/letsencrypt/live/foyer.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/foyer.example.com/privkey.pem;

    add_header Strict-Transport-Security "max-age=31536000" always;

    location / {
        proxy_pass         http://127.0.0.1:3310;
        proxy_http_version 1.1;
        proxy_set_header   Host              $http_host;
        proxy_set_header   X-Forwarded-Host  $http_host;
        proxy_set_header   X-Forwarded-Proto $scheme;
        # Append the address nginx sees; Foyer counts from the right (FOYER_TRUSTED_PROXIES=1).
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
    }
}

server {
    listen 80;
    server_name foyer.example.com;
    return 301 https://$host$request_uri;
}
```

`$http_host` is the `Host` header exactly as the browser sent it, including a non-standard port (`foyer.example.com:8443`). `$host` drops the port, and on a non-standard port that breaks Server Actions, see [below](#server-actions-and-the-host).

`$proxy_add_x_forwarded_for` appends nginx's own peer address to whatever the client sent. That is safe because Foyer reads the **last** entry (n = 1): whatever a client puts in the header sits to the left and is ignored. If you would rather not pass client-supplied values on at all, use `proxy_set_header X-Forwarded-For $remote_addr;` instead, which replaces the header.

If nginx itself sits behind a CDN or load balancer, `$remote_addr` is the CDN, not the visitor. Either restore the real address first (`real_ip_header` with `set_real_ip_from` for the upstream ranges, then `$remote_addr` is the visitor and `FOYER_TRUSTED_PROXIES=1` is right), or keep appending and set `FOYER_TRUSTED_PROXIES=2`, so the entry the CDN added (the visitor) counts.

## Server Actions and the host

Onboarding and the settings page save through Next.js Server Actions. Next.js protects them against cross-site requests itself: it takes the host from the `Origin` header of the browser and compares it with the host of the request, which it reads from `X-Forwarded-Host` (the first entry) and otherwise from `Host`. If they differ, the action fails with "Invalid Server Actions request" (a 500 in the browser). So the proxy has to pass the **public** host on:

- Do not set `Host` to the internal address (`proxy_set_header Host 127.0.0.1` or similar), and do not overwrite `X-Forwarded-Host` with something internal.
- On a non-standard port the value must contain the port, because the browser's `Origin` does (`https://foyer.example.com:8443`). In nginx use `$http_host`, not `$host`.
- With several proxies, the **first** entry of `X-Forwarded-Host` must be the public host.

This check is separate from Foyer's own origin check against `FOYER_PUBLIC_URL`; both have to pass.

## Client IP and rate limits

Foyer limits sign-in, PIN polling and image requests per client IP. It reads that IP from `X-Forwarded-For`, which is a comma-separated list: every proxy appends the address it received the request from, and a value the client sends on its own stays at the left of what the proxies add.

`FOYER_TRUSTED_PROXIES` (default `1`) tells Foyer how many proxies of yours are in front of it, and so which entry counts: **the n-th from the right**. Anything further left is never trusted.

| Setup | `X-Forwarded-For` arriving at Foyer | `FOYER_TRUSTED_PROXIES` |
|---|---|---|
| Visitor → your proxy → Foyer | `visitor` | `1` (default) |
| Visitor → CDN → your proxy (appends) → Foyer | `visitor, cdn` | `2` |
| Visitor → CDN → your proxy (restores the real IP first) → Foyer | `visitor` | `1` |
| No proxy sets the header | none | `0` (header ignored, limits cannot tell visitors apart) |

Too low a value makes Foyer take your proxy or the CDN for the visitor, so everyone shares one limit. Too high a value lets a visitor choose their own entry and escape the limit. To check what arrives, log the header at your proxy for a test request, then count from the right.

## Plex sign-in

Sign-in works like this: the browser creates a PIN at plex.tv, the guest confirms it in a Plex window, and plex.tv sends the browser back to Foyer. Foyer then asks plex.tv whether the PIN was confirmed and reads the guest's identity and server access. For this to work:

1. **`FOYER_PUBLIC_URL` is the address guests open**, for example `https://foyer.example.com`. Plex's return address is built from it (`<FOYER_PUBLIC_URL>/login/fertig`). The page must run under the same host; if a guest opens Foyer under another hostname, Plex aborts the sign-in and sends them to plex.tv.
2. The address must be reachable from the guest's browser, and valid HTTPS (plex.tv shows "This application is at foyer.example.com").
3. Your Foyer container needs outbound access to `plex.tv` and to your Plex server. The browser needs access to `plex.tv` too (the Content Security Policy allows exactly that origin for sign-in).
4. Foyer shows up in the guest's Plex account under *Account → Authorised devices* as "Foyer". Foyer discards the token after sign-in; removing the entry does not end a Foyer session (use "Sign out everywhere" for that).

Some situations are handled for you: on phones and in-app browsers the sign-in runs in the same window instead of a popup, and if Plex returns the guest in a different browser than the one that started the sign-in (for example from a messenger's built-in browser into the system browser), a short-lived one-time key in the return URL completes it. That key is removed from the address bar immediately, expires after 5 minutes and works once. In another browser than the one that started the sign-in, Foyer first shows the account name and asks for confirmation before it signs in. The key does appear in the query string of `/login/fertig` and of the poll request `/api/auth/pruefen` in your proxy's access log. Keep those logs private, or redact the query string of these paths (see below).

Redacting the query string of the login paths, so the key never reaches the log:

```caddyfile
foyer.example.com {
	log {
		format filter {
			wrap json
			fields {
				request>uri query {
					replace w REDACTED
				}
			}
		}
	}
	reverse_proxy 127.0.0.1:3310
}
```

```nginx
# in the http block: log the path without the query string
log_format foyer '$remote_addr [$time_local] "$request_method $uri" $status $body_bytes_sent';
access_log /var/log/nginx/foyer.access.log foyer;
```

For local development, use the machine's LAN address as `FOYER_PUBLIC_URL` and in `FOYER_DEV_ORIGINS`, not `127.0.0.1` (see [CONTRIBUTING.md](../CONTRIBUTING.md)).

## Checks

```bash
curl -s https://foyer.example.com/api/health                    # {"status":"ok"}
curl -sI https://foyer.example.com/ | head -n 3                 # a redirect to /login, no page content
```

After signing in from a browser, the developer tools (Storage → Cookies) should show `foyer_session` with `Secure`, `HttpOnly` and `SameSite=Lax`. Port 3310 must not be reachable from other machines on your network.

```bash
curl -sI https://foyer.example.com/ | grep -i strict-transport-security   # max-age=…
```

If sign-in or "Sign out" ends in 403, the address in the browser does not match the origin of `FOYER_PUBLIC_URL` (scheme, host and port; see the table above). If everyone seems to share one rate limit, `X-Forwarded-For` carries the proxy's address instead of the visitor's: check `FOYER_TRUSTED_PROXIES` ([Client IP and rate limits](#client-ip-and-rate-limits)).


| Saving fails | Likely cause |
|---|---|
| Settings page or onboarding: error 500, log says "Invalid Server Actions request" | The proxy does not pass the public host (see [Server Actions and the host](#server-actions-and-the-host)): internal `Host`, overwritten `X-Forwarded-Host`, or the port missing on a non-standard port (nginx `$host`). |
| Saving ends in "gesperrt" | The `Origin` of the browser is not the origin of `FOYER_PUBLIC_URL`, `FOYER_SETTINGS_UI=false` is set, or the session is no longer the owner's. "limit" means more than 30 saves per minute. |
| 403 | Foyer's origin check: the address in the browser differs from `FOYER_PUBLIC_URL`. |
