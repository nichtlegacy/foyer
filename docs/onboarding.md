# Onboarding

Goal: someone who has been invited to the server is set up after about ten minutes and knows how the server works. No question stays open that Foyer can answer.

Names in quotation marks are the German interface texts.

## Path

1. Invitation and share in Plex (how the operator invites is up to them). The invitation text or invitation page links to `/willkommen` of this instance.
2. `/willkommen` without a session: a short welcome and "Mit Plex anmelden" (sign in with Plex; login with `next=/willkommen`).
3. After the first login everyone lands in `/willkommen` automatically, as long as onboarding is neither completed nor skipped. "Überspringen" (skip) is available on every step; restart it from the account menu ("Einrichtung wiederholen").

## Steps

| # | Step | Contents |
| --- | --- | --- |
| 1 | Welcome | Name from the session, what the server is (a private Plex server with films, series and more), what comes next (progress in steps), estimated duration |
| 2 | Your devices | Selection cards from `src/lib/geraete.ts` (without "Privatsphäre"/privacy), grouped by kind, multiple selection. Preselected: devices Tautulli already knows for the person (`deineGeraete`). At least one |
| 3 | Per chosen device | The guide from `src/content/<language>/anleitungen/<slug>.mdx`, guided: **one view per device**, in which you click through the steps in the browser (step list on the left, a bar on a phone; "Erledigt, weiter" (done, next), back, arrow keys), without reloading. The install step shows the app card (`src/lib/apps.ts`) with store links. The last step is called "Fertig mit Apple TV" (done with Apple TV) and leads to the next chosen device |
| 4 | Privacy | The `privatsphaere` guide, guided as above (once, applies to all devices) |
| 5 | Libraries | The person's shared libraries with a short explanation from `foyer.yaml` (`kurz`), never hidden ones, and the path of a request (only with Seerr, as on /bibliothek, compact) |
| 6 | Collections | That collections exist (the ones the operator created in Plex) and where to find them (Plex: the "Collections" tab in the library; Foyer: /sammlungen). One tile per film or series library of the person (at most six, only with collections) showing the posters of its first collections and the number of collections, linking to the library under /sammlungen; if there are more than six, a sentence appears below. Groups by Kometa prefix are planned for after 0.1.0 |
| 7 | Requests | Only with Seerr (`SEERR_URL`, `SEERR_KEY`); without it the step is dropped and the count ("Schritt x von y") has one step fewer. Seerr in three sentences, a link to Seerr, a pointer to "Wunsch kommt nicht an" (request does not arrive). Saved progress `wuensche` leads to the next step when Seerr is off |
| 8 | Foyer itself | What the site can do: guides, collections, search (Ctrl K, `/`), help with "Was ist los?" (what is wrong?), status (only with Kuma), your devices. One tile each with a small drawing and a sentence, link in a new tab |
| 9 | Done | Links to Plex Web and (with Seerr) Seerr, the devices that were set up as tiles, a "Zum Guide" (to the guide) button → `/` |

Progress is saved after every step so that you can continue at the same place later (also on another device). Between views it goes through the server action `gehe` (reloads); within a guide it goes through `merkeSchritt` in the background (no reload, key `geraet:<slug>:<n>`).

## Design

- Its own calm shell without the main navigation: logo, progress and "Überspringen" at the top, back and next at the bottom (fixed to the bottom edge on a phone). Tokens and building blocks from `globals.css`.
- Progress as a thin bar plus "Schritt 3 von 8" (step 3 of 8). Inside a guide additionally "Schritt 2 von 6" and the step list.
- Keyboard: Enter or right arrow = next, left arrow = back. Focus moves to the new heading on every change.
- Motion: a short transition (opacity, translate 8 px, 200 ms), none with reduced motion.

## Storage (`src/server/nutzer.ts`)

SQLite via `node:sqlite`, file `FOYER_DB_PATH` (default `./data/guide.db`, in the container in the volume). One table:

```sql
create table if not exists nutzer (
  plex_id integer primary key,
  name text not null,
  erster_login text not null,
  letzter_login text not null,
  onboarding_schritt text,          -- e.g. "geraet:apple-tv:3" (device, third step)
  onboarding_fertig text,           -- ISO time or null
  onboarding_uebersprungen text,    -- ISO time or null
  geraete text not null default '[]' -- JSON list of the chosen slugs
);
```

Only the Plex ID, display name and times; no tokens, no e-mail.

## Security

- Every read and write takes the Plex ID from the signed session, never from the request, URL or form. There is no route that returns the data of another Plex ID (except the admin view).
- Writes go through server actions or a POST route; CSRF is covered by the origin check in `src/proxy.ts`. Inputs (step, device slugs) are checked against fixed lists (zod); unknown values are discarded.
- Libraries and images stay as in [architecture.md](architecture.md): only shared library IDs from `shared_servers`, and the image proxy checks against them.
- Admin: access only if the session is `admin` and the Plex ID matches the owner (checked twice), otherwise 404.
