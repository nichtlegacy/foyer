# Statistics

The `/statistik` page is in the navigation, signed in only. Two areas: **Du** (you) and **Server**. Requirements:

- Signed out: nothing. The page redirects to the sign-in, and the navigation shows the item only when signed in.
- Most watched titles across all users: yes, anonymous. Never names or rankings of other people.
- Periods: 30 days and 365 days (a switch); further back reaches only as far as Tautulli has stored.
- Year in review: planned, not implemented yet (see below).

Names in quotation marks are the German interface texts.

## Data sources (Tautulli API v2, read-only, via `src/server/tautulli.ts`)

| Purpose | Command | Filter |
| --- | --- | --- |
| Plays per day | `get_plays_by_date` | `time_range`, optional `user_id` |
| Weekday, hour | `get_plays_by_dayofweek`, `get_plays_by_hourofday` | `time_range`, `user_id` |
| Months | `get_plays_per_month` | `user_id` |
| Original or transcoded | `get_plays_by_stream_type` | `time_range`, `user_id` |
| Top titles, platforms, concurrent streams | `get_home_stats` | `time_range`; never show user rankings (`top_users`) |
| Own history details (duration, series marathon, genres via Plex metadata) | `get_history` | `user_id`, `after` |

Add new commands to the allowlist `KOMMANDOS`. Everything with `user_id` comes exclusively from the session, never from the URL. Cache per user and period (`cache.hole`, 15 min for 30 days, 6 h for 365 days). Test data is invented (`src/server/fixtures/`), never derived from a real server.

## Area "Du" (you)

1. Header: hours watched and plays in the period, compared with the period before.
2. Trend: a line per day (30 days) or per month (365 days).
3. When you watch: a weekday × hour heatmap with one sentence about it ("Meist sonntags ab 20 Uhr", mostly Sundays from 8 pm).
4. What you watch: top series and top films as a poster row (image proxy, link into Plex), share of films, series, anime.
5. How you watch: devices by share (logos from `src/lib/marken.ts`), share of original quality; a lot of transcoding → link to the help page "Direct Play".
6. Moments: longest marathon in one day, series with the most episodes, first title in the period.

## Area "Server"

1. Stock and growth: titles added per month (Plex `addedAt`), current numbers without duplicates (`daten.bestand`).
2. In demand: most watched films and series (anonymous), poster row.
3. Load: plays by hour and weekday, peak of concurrent streams.
4. Requests: fulfilled requests and the median time until fulfilment, if Seerr provides it (open, needs its own check).
5. Show only libraries the person can see; never hidden ones (`ausblenden` in foyer.yaml).

## Year in review (planned, not implemented)

The `/statistik/<year>` page does not exist yet. It is meant to be available from 1 December for the current year, afterwards for past years (from the first year with data, a partial year). A sequence of large cards: total hours, top titles, favourite time, device, marathon, "You were among the first to watch X" only if it can be backed up without naming others. Sharing as an image is a later step.

## Start page

"<Name> in Zahlen" (<Name> in numbers; display name from `foyer.yaml`) stays a preview with three or four numbers and the link "Mehr in der Statistik" (more in statistics; signed in).

## Design

Per `DESIGN.md`: one accent colour per chart (the value that matters), everything else neutral; numbers in `tabular-nums`; tooltips through `src/components/tip.tsx`; loading placeholders of the same height; reduced motion. Charts without a new dependency, as SVG (like `wiedergaben.tsx`), unless a component proves to be too large.

## Privacy and checks

- Extend the leak test: signed out no content of `/statistik`, signed in no other users' names, `top_users` appears nowhere.
- `user_id` only from the session; a test that a parameter in the URL is ignored.

## Implementation

1. Data layer: Tautulli commands, types, fixtures, tests. **Done** (see below).
2. "Du" page (30/365 days). **Done** (`/statistik?zeitraum=30|365`; "Server" is prepared as a dimmed tab).
3. "Server" page. **Done** (`/statistik?bereich=server`, 2026-11-08): the same building blocks as "Du" over all plays without `user_id`, plus resolution of the files (`get_plays_by_source_resolution`, also in "Du") and the peak of concurrent streams instead of "Meiste Folgen" (most episodes). One view for everyone; the admin sees more only through their own libraries, anything personal stays on `/admin`. Stock and growth (point 1 above) and requests (point 4) are still missing.
4. Year in review (planned, not implemented).
5. Start page: preview and link.

1 and 2 before 3 and 4; 3 and 4 can run in parallel.

### State of steps 1 and 2 (2026-11-08)

Data sources per figure in the "Du" area (all with the session's `user_id`, cache per person and period, 15 min or 6 h):

| Figure | Source |
| --- | --- |
| Hours, plays, comparison with the period before, trend | `get_plays_by_date` with `time_range` = 2 × days, once with `y_axis=plays`, once with `duration`. Only the series "TV" and "Movies" are counted (music is hidden). Trend at 365 days: calendar months built from the daily values; the edges are partial months (tooltip "ab 9.11." (from 9 Nov), "bis heute" (until today)) so that the sum matches the headline numbers. `get_plays_per_month` is in the allowlist but not needed here (months result from the days; it is ready for the year in review) |
| Heatmap, sentence about it, longest day, series with the most episodes | `get_history` of the person (`grouping=1`, at most 10,000 rows per person; the server period at most 50,000), time zone `FOYER_TIMEZONE`. If the limit is exceeded (`recordsFiltered` is greater than the rows returned), Foyer writes one warning per source to the log (numbers only); the oldest rows are then missing. The heatmap needs weekday and hour together, which `get_plays_by_dayofweek` and `get_plays_by_hourofday` do not provide (they are separate); both are in the allowlist for the server load |
| Top series, top films, share of films/series/anime, devices | `get_home_stats` with `user_id` (`top_tv`, `top_movies`, `top_libraries`, `top_platforms`). `top_users` and all names are never read. Titles only from the person's libraries, never hidden ones (`ausblenden` in foyer.yaml); anime is the library with the `anime` characteristic; the same title in two libraries counts once. Devices come as platform (Android instead of Android TV) |
| Original quality | `get_plays_by_stream_type` (Direct Play and Direct Stream = original). From 20 % transcoded: link to `/hilfe/direct-play` |

Fixtures: `src/server/fixtures/statistik.json` (invented plays of one person) with images in `public/fixtures/`, fetched by `scripts/fixtures-bilder.mjs` (freely licensed or public-domain works, sources in `NOTICE`). Tautulli keeps keys of deleted titles; such titles would show an empty poster field (image proxy 404) with the title in live operation, the fixtures do not contain them.

Open for later: comparison values for people who are younger than the previous period are compared without a hint (Tautulli reaches back only as far as it has stored history).
