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

Postgres runs in `docker-compose.yml` as service `db` (image `postgres:16`, port 5432, named volume `eventlog-db`). Migrations are plain SQL files in `src/db/migrations`, applied in filename order and recorded in the `schema_migrations` table. `0001_init.sql` creates every table.

To stop the database and keep its data, run `docker compose stop db`. To delete the data, run `docker compose down -v`.

## Event agent

`npm run agent:run` runs one ingest cycle and exits. Each cycle fetches the configured sources, keeps events that start within `AGENT_LOOKAHEAD_DAYS` and (for Ticketmaster) within `EVENTLOG_RADIUS_KM`, and upserts them by source and external id. An event's status (hidden or removed) is never changed by the agent.

Sources and summaries are off until you set their values in `.env`:

- `TICKETMASTER_API_KEY`: Ticketmaster Discovery API (v2). Empty disables it.
- `ICS_SOURCE_URLS`: comma-separated iCal feeds that you have confirmed you may use. Empty disables them.
- `ANTHROPIC_API_KEY` and `SUMMARY_MODEL`: LLM summaries. An empty key disables them. A key without a model makes the config check fail.

With no source set, the run exits 0 and records a `no_sources` row in `agent_runs`. Otherwise each run records one row with status `ok`, or `partial` when a source failed. A summary is generated only for an event that has none or whose title, start, venue, or category changed.

Before production use, confirm Ticketmaster's current terms for attribution and caching. The default Discovery quota is 5,000 calls per day.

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

## Moderation and admin

- Any signed-in user can report an event. An event with `REPORT_AUTO_HIDE_THRESHOLD` distinct reporters (default 3) is hidden automatically. One user's repeat reports count once.
- Admins: add your email to `ADMIN_EMAILS` (comma-separated, case-insensitive), sign up or log in with that email, and open `/admin/events`. From there you can hide a published event, restore a hidden one, or remove any event. The page lists the most reported events first.
- Remove one event from the command line: `npm run event:remove -- <slug>`. The command does not purge the cache. Hidden and removed events may still show for up to 300 seconds, or until the next cache purge.
- Purge the listing cache by hand (set `REVALIDATE_SECRET` first):

```sh
curl -i -X POST http://localhost:3000/api/revalidate \
  -H "Authorization: Bearer $REVALIDATE_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tags":["events:list"]}'
```

The route returns 204 on success, 401 for a wrong token, and 404 when `REVALIDATE_SECRET` is empty.
