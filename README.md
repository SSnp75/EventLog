# EventLog

EventLog lists upcoming local events. Anyone can browse the site without an account. Logged-in users can add events, react to them (going, interested, not for me), and get a personal feed ranked by their interests and reactions. A scheduled agent pulls public event listings into the same database.

Stack: Next.js 16 (App Router), React 19, TypeScript, PostgreSQL 16, postgres.js, zod, vitest.

## Prerequisites

- Node.js 24 (Next.js 16 requires Node 20.9 or newer)
- Docker Desktop, running

## Setup

```powershell
copy .env.example .env
docker compose up -d db
npm ci
npm run db:migrate
npm run dev
```

Open http://localhost:3000. Edit `.env` if you need different values. Never commit `.env`.

## npm scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on port 3000. |
| `npm run build` | Production build. Does not need a database. |
| `npm run start` | Serve the production build on port 3000. |
| `npm run lint` | ESLint over the project. |
| `npm run typecheck` | `tsc --noEmit` with strict mode. |
| `npm test` | Unit tests. No database or network. |
| `npm run test:integration` | Integration tests. Needs `DATABASE_URL` (the docker Postgres). |
| `npm run db:migrate` | Apply pending SQL migrations from `src/db/migrations`. Safe to run again. |
| `npm run agent:run` | Run one ingest cycle of the event agent, then exit. |
| `npm run event:remove -- <slug>` | Mark one event as removed from the command line. |

## Database

Postgres runs in `docker-compose.yml` as service `db` (image `postgres:16`, port 5432, named volume `eventlog-db`). Migrations are plain SQL files in `src/db/migrations`, applied in filename order and recorded in the `schema_migrations` table. `0001_init.sql` creates every table. `0002_places_and_scope.sql` adds the `places` table with six US metro seeds (San Francisco, Los Angeles, New York, Chicago, Austin, Seattle), the `user_home_places` table, and the nullable event columns `region`, `country_code`, `provider`, `source_score`, and `also_listed_by`. It backfills `country_code` to `US` for existing rows, assuming the existing site is US-based.

To stop the database and keep its data, run `docker compose stop db`. To delete the data, run `docker compose down -v`.

## Event agent

`npm run agent:run` runs one ingest cycle and exits. Ticketmaster is searched once for each row in the `places` table, within 250 km (the regional radius in `src/lib/location/scope.ts`) of that place's centre, so one run makes one Ticketmaster call per place. The sources are three open-data datasets (two King County datasets on by default, and a Seattle dataset off by default), the Ticketmaster Discovery API, and the iCal feeds you list in `ICS_SOURCE_URLS`. iCal events skip the distance check and have no coordinates, so they are listed as local only, under the place whose name equals `EVENTLOG_LOCALITY_NAME`. They do not appear under other places. Each cycle keeps events that start within `AGENT_LOOKAHEAD_DAYS` and upserts them by source and external id. An event's status (hidden or removed) is never changed by the agent.

The built-in sources are these three datasets. The two King County datasets are on by default. The Seattle dataset is off by default and runs only when `SOCRATA_SEATTLE_SOURCE_ENABLED=true`. Each one is read through its Socrata API (SODA JSON, no login), with one request per dataset per run.

- King County public events, `ixih-h5vd`, and King County DCHS main calendar, `ihej-kxp4`: <https://data.kingcounty.gov/County-Operations/public-events/ixih-h5vd> and <https://data.kingcounty.gov/County-Operations/DCHS-main-calendar/ihej-kxp4>. The dataset metadata at `https://data.kingcounty.gov/api/views/<id>.json` sets `licenseId` to `PUBLIC_DOMAIN`. The portal terms, <https://data.kingcounty.gov/terms>, grant "a limited, revocable license to use, reproduce, and redistribute the Data". They also say: "Should you use the Data for any purposes, you agree to provide the following legend, prominently displayed: 'data provided by permission of King County' unless otherwise agreed by King County in writing." Events from these two datasets show that legend on the listing cards and on the event page.
- Seattle Special Events Permits, `dm95-f8w5`: <https://data.seattle.gov/Community-and-Culture/Special-Events-Permits/dm95-f8w5>. The metadata at `https://data.seattle.gov/api/views/dm95-f8w5.json` sets `licenseId` to `PUBLIC_DOMAIN`. This is the license cited for this dataset. Its portal terms are an open item: the Seattle portal terms page could not be read, so no terms clause is cited. The dataset is off by default.
- Robots: both portals' `robots.txt` disallow only browse, catalog, facet, login, and OData paths. The `/resource/` path used here is not disallowed. Both set `Crawl-delay: 1`. The code makes one request per dataset per run and waits 1 second before each Socrata request after the first, so consecutive requests are at least 1 second apart.
- King County public events, https://data.kingcounty.gov/County-Operations/public-events/ixih-h5vd (dataset `ixih-h5vd`). Columns used: `start_time`, `end_time`, `event_name`, `location_name`, `location` (GeoJSON point), `url`.
- King County DCHS main calendar, https://data.kingcounty.gov/County-Operations/DCHS-main-calendar/ihej-kxp4 (dataset `ihej-kxp4`). Same columns as above.
- Seattle special events permits, https://data.seattle.gov/Community-and-Culture/Special-Events-Permits/dm95-f8w5 (dataset `dm95-f8w5`). Columns used: `event_start_date`, `event_end_date`, `name_of_event`, `event_location_neighborhood`, `year_month_app`. This dataset lists permit applications, not confirmed events. Each entry is titled `<name> (permit application)`, has no coordinates, and is listed as local only under a place whose name equals `King County, WA`. It is never shown as a confirmed event.

The three datasets are stored as the `socrata` provider. Their times are Pacific local time, because the datasets carry no time zone. Their events are labelled with the locality `King County, WA`. A dataset returns at most 1000 rows per run. Set `SOCRATA_SOURCES_ENABLED=false` to skip all three. The Seattle dataset runs only when `SOCRATA_SEATTLE_SOURCE_ENABLED=true` (default `false`). Optional app tokens, one per portal, are `SOCRATA_KING_COUNTY_APP_TOKEN` and `SOCRATA_SEATTLE_APP_TOKEN`. They are sent as the X-App-Token header and are never logged.

Sources and summaries are off until you set their values in `.env`:

- `TICKETMASTER_API_KEY`: Ticketmaster Discovery API (v2). Empty disables it. Keep it empty until you have read Ticketmaster's current terms. The code is ready, but the source is off by default.
- `ICS_SOURCE_URLS`: comma-separated iCal feeds that you have confirmed you may use. Empty disables them. Use at most 5 URLs; a sixth fails the config check. Pick feeds whose terms allow automated reading, and check each feed's terms yourself. This project ships no feed URLs: the operator supplies 1 to 5 feed URLs, and should record each feed's terms link next to its URL.
- `ANTHROPIC_API_KEY` and `SUMMARY_MODEL`: LLM summaries. An empty key disables them. A key without a model makes the config check fail.

With every source off (`SOCRATA_SOURCES_ENABLED=false`, no Ticketmaster key, no iCal URL), the run exits 0 and records a `no_sources` row in `agent_runs`. Otherwise each run records one row with status `ok`, or `partial` when a source failed. A summary is generated only for an event that has none or whose title, start, venue, or category changed.

The listing and the event page show the stored summary when one exists. Listings sort by popularity: 2 x going + 1 x interested + 5 x source score, where the source score counts as 0 when the source gives none (iCal does not). Ties go to the earlier start, then to the smaller id. Views are not counted, because the app does not store them. On a place listing, scope (local, regional, national) comes before popularity.

An event that appears in both sources is stored once. Two events are duplicates when their titles match after ignoring case, accents, and punctuation, their starts are within 30 minutes, and their venues match: either the venue names match, or both coordinates are within 0.3 km. The first event seen wins. Stored agent rows are seen first, then Ticketmaster events in place order, then the Socrata datasets in the order listed above, then iCal events. Two events from the same provider are duplicates by the same rule. Only the first is kept, and no `also_listed_by` entry is written for the other. A duplicate is not inserted. Its provider is added to the winner's `also_listed_by`. A duplicate never re-adds an event that an admin hid or removed.
Ticketmaster stays off until its terms are read. Before enabling it, confirm its current terms for attribution and caching. The default Discovery quota is 5,000 calls per day, so a run with N places uses N calls.

Schedule the agent outside the app:

```sh
# Linux cron: every 6 hours
0 */6 * * * cd /path/to/EventLog && npm run agent:run
```

```powershell
# Windows Task Scheduler: every 6 hours
schtasks /Create /SC HOURLY /MO 6 /TN EventLogAgent /TR "cmd /c cd /d c:\Projects\EventLog && npm run agent:run"
```

Set `APP_BASE_URL` and `REVALIDATE_SECRET` so the agent can purge the listing cache after each run. Without them, new events appear after the 60-second listing window.

## Location

The home page lists events near one place. Choose a place with the picker on `/` (`/?place=<slug>`, for example `/?place=chicago-il`). The picker is a plain form, so it works with JavaScript off. A default place is used when no place is chosen; set it with `EVENTLOG_DEFAULT_PLACE` (default `san-francisco-ca`).

- "Use my location" is optional. It asks the browser for a position only after you click it, picks the nearest place, and opens `/?place=<slug>`. The coordinates stay in the browser and are never sent to the server.
- Events are grouped by scope relative to the place: local within 25 km, regional within 250 km, national beyond that. Only events in the place's country are shown. An event without coordinates is local when its city equals the place name. Within each scope, events are ordered by popularity, then by start time.
- Signed-in users save a home place at `/settings/location`. `/for-you` uses it, with the user's interests and reactions. Without a home place, `/for-you` uses the default place and links to the settings page.
- Each place view reads at most 2,000 upcoming events. Events beyond that cap, sorted by start time, are not shown.

## Moderation and admin

- Any signed-in user can report an event. An event with `REPORT_AUTO_HIDE_THRESHOLD` distinct reporters (default 3) is hidden automatically. One user's repeat reports count once.
- Admins: add your email to `ADMIN_EMAILS` (comma-separated, case-insensitive). Self-service signup refuses these addresses, so create the account with `EVENTLOG_ADMIN_PASSWORD=<password> npm run admin:create -- <email> <display name>`, then log in and open `/admin/events`. Before you add an address, check that no existing account uses it, because an existing account with a listed address gets admin rights. From there you can hide a published event, restore a hidden one, or remove any event. The page lists the most reported events first.
- Remove one event from the command line: `npm run event:remove -- <slug>`. The command does not purge the cache. Hidden and removed events may still show for up to 300 seconds, or until the next cache purge.
- Purge the listing cache by hand (set `REVALIDATE_SECRET` first):

```sh
curl -i -X POST http://localhost:3000/api/revalidate \
  -H "Authorization: Bearer $REVALIDATE_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tags":["events:list"]}'
```

The route returns 204 on success, 401 for a wrong token, and 404 when `REVALIDATE_SECRET` is empty.

## SEO

- `/sitemap.xml` lists published events that have not ended more than a day ago. Hidden and removed events are left out. The sitemap is regenerated at most once an hour.
- `/robots.txt` allows every public page, disallows `/admin`, `/api`, `/for-you`, `/settings`, `/events/new`, `/login`, and `/signup`, and points to the sitemap.
- Each event page has one schema.org `Event` JSON-LD block (start and end dates, venue, address, status), a canonical URL, and Open Graph tags. A `<` in the JSON is escaped, so event titles cannot close the script tag.
- Event pages stay up after the event ends, so search engines keep their dates. Such events leave the sitemap one day after they end.

## Deployment

The full deployment guide is in [docs/deployment.md](docs/deployment.md). Open items for this release are in [docs/open-items.md](docs/open-items.md).

```powershell
copy .env.example .env
# Edit .env: set APP_BASE_URL to the public URL and the locality values.
npm ci
npm run db:migrate
npm run build
npm run start
```

- `npm run start` serves on port 3000. Put a CDN in front of it. The CDN must honor `s-maxage`, because that header is what lets it keep event pages and the unfiltered listing across visitors. A CDN can keep the unfiltered `/` for up to 60 seconds plus the 60-second origin window, about 120 seconds in all. This app cannot purge a CDN, so new events, hides, and reaction counts reach CDN visitors only after that window.
- `npm run build` does not read the database. `/sitemap.xml` renders on its first request and caches its event list for an hour, so the database must be reachable at runtime, not at build time.
- Run `npm run db:migrate` before each start after an upgrade. It applies only new migrations.
- Required at runtime: `DATABASE_URL`, `APP_BASE_URL`, `EVENTLOG_LOCALITY_NAME`, `EVENTLOG_LOCALITY_TIMEZONE`, `EVENTLOG_LOCALITY_LAT`, `EVENTLOG_LOCALITY_LNG`, `EVENTLOG_RADIUS_KM`. `APP_BASE_URL` goes into canonical URLs, the sitemap, and the agent's cache purge.

## Caching

| Route | Origin cache (Next) | Cache-Control sent | How it refreshes |
| --- | --- | --- | --- |
| `/` (listing, without `q` or `page`) | Renders per request, because it reads the query string. The listing query result is cached for 60 seconds. | `public, s-maxage=60` (set in `next.config.ts`) | Origin query cache expires after 60 seconds, or on an `events:list` purge. A CDN keeps its copy up to 60 seconds more, and an `events:list` purge does not reach it |
| `/?place=<slug>` (without `q` or `page`) | Renders per request. The place listing is cached for 60 seconds, per place and page. | `public, s-maxage=60` (set in `next.config.ts`; each place has its own CDN entry) | Origin query cache expires after 60 seconds, or on an `events:list` purge. The place list in the picker is cached for 3600 seconds under its own tag, `places:list`, which the agent does not purge |
| `/?q=...` and `/?page=...` (search and pagination) | Renders per request, with the same 60-second query cache. | `private, no-cache, no-store, max-age=0, must-revalidate` | Query cache expires after 60 seconds, or on an `events:list` purge |
| `/events/[slug]` | Incremental static regeneration, 300 seconds. Each slug renders on its first request. | `s-maxage=300, stale-while-revalidate=31535700` | 300 seconds, or an `events:list` purge |
| `/sitemap.xml` | Renders on request (not prerendered at build). The event list is cached for 3600 seconds. | `public, max-age=0, must-revalidate` (no `s-maxage`, so a CDN asks the origin on each request) | 3600 seconds (an `events:list` purge does not reach it) |
| `/robots.txt` | Prerendered at build | `public, max-age=0, must-revalidate` | Rebuild |
| `/for-you`, `/settings/interests`, `/settings/location`, `/events/new`, `/admin/*`, `/login`, `/signup`, `/api/me` | Never cached | `private, no-cache, no-store, max-age=0, must-revalidate` | Not applicable |

- Creating an event, reporting, hiding, or restoring calls `updateTag('events:list')` in the web app. Listing and event pages then show the change on the next request.
- Reacting does not purge the cache. The acting user sees their new counts at once, from the action's response. Other visitors see new counts on the listing within 60 seconds at the origin (plus the CDN window, see Deployment), and on an event page within 300 seconds.
- An `events:list` purge refreshes every listing and event page, not just the one that changed. Create, report, hide, and restore still cause that origin re-render.
- `npm run event:remove` does not purge the cache. The removed event can show for up to 300 seconds. Send the purge request from "Moderation and admin" to remove it at once.
- The agent purges `events:list` after each run when `APP_BASE_URL` and `REVALIDATE_SECRET` are both set.

## Scaling

- The design estimate is 1,000,000 visitors and about 10 million page views a month, which is about 40 requests a second at peak. Most of those are event pages, which a CDN can serve from its cache. This estimate was not load tested.
- A place view ranks at most 2,000 upcoming events in memory (`PLACE_CANDIDATE_LIMIT` in `src/lib/location/candidates.ts`). Events beyond the cap, sorted by start time, do not appear in that place. Raise the cap only after measuring the cost.
- One origin with a CDN in front is enough for that estimate. Each Node process keeps its own cache. `revalidateTag` and `updateTag` clear only the process that receives the call, so running several origins needs a shared cache handler. That is not built yet.
- Reaction counts on other visitors' pages lag by the cache windows, and the app does not purge them per reaction. A targeted per-event purge needs a per-event cache tag on the listing and event page, or the counts moved out of the cached pages. Neither is built yet.

## Operator checklist

- [ ] Set `APP_BASE_URL` to the public address, with `https://` in production.
- [ ] Set `ADMIN_EMAILS` to the admin email addresses, then create each admin account with `npm run admin:create` (see "Moderation and admin").
- [ ] Set `REVALIDATE_SECRET` to a long random value. The agent and the purge request need it.
- [ ] Schedule `npm run agent:run` (see "Event agent").
- [ ] Set `SUMMARY_MODEL` when `ANTHROPIC_API_KEY` is set.
- [ ] Confirm the terms for Ticketmaster and for each `ICS_SOURCE_URLS` feed before production use.
- [ ] Read the Seattle portal terms, which could not be fetched, before setting `SOCRATA_SEATTLE_SOURCE_ENABLED=true`. The dataset license is `PUBLIC_DOMAIN`.
- [ ] Check the locality values (`EVENTLOG_LOCALITY_*`, `EVENTLOG_RADIUS_KM`).
