# Deployment

This guide covers one production server with Node.js and PostgreSQL, a reverse proxy in front of it, and the
ingest agent scheduled on the same server. For what this release leaves out, read [open-items.md](open-items.md).

## Requirements

- Node.js 24. This release was built and tested on Node 24.
- PostgreSQL 16. `docker-compose.yml` runs `postgres:16`, and the migrations are written for it.
- A reverse proxy or load balancer that terminates TLS (see "Reverse proxy and TLS").

## Environment variables

Set these in the server's environment, or in a `.env` file kept readable only by the service user. Never commit
`.env`. Never paste a secret value into a ticket, a log, or a chat.

Secret values are marked **secret**. Their values are never printed by the app.

### Required at runtime

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | **Secret**: includes the database password. A `postgres://` URL. |
| `APP_BASE_URL` | Public base URL, without a trailing slash, with `https://` in production. Used for canonical URLs, the sitemap, and the agent's cache purge. |
| `EVENTLOG_LOCALITY_NAME` | Display name of the home locality, for example `San Francisco, CA`. |
| `EVENTLOG_LOCALITY_TIMEZONE` | IANA time zone, for example `America/Los_Angeles`. Event times are typed and shown in this zone. |
| `EVENTLOG_LOCALITY_LAT` | Latitude of the locality centre, from -90 to 90. |
| `EVENTLOG_LOCALITY_LNG` | Longitude of the locality centre, from -180 to 180. |
| `EVENTLOG_RADIUS_KM` | Radius in kilometres, from 0.1 to 1000. See `.env.example`. |

### Locality (optional)

| Variable | Default | Notes |
| --- | --- | --- |
| `EVENTLOG_LOCALITY_COUNTRY_CODE` | `US` | Two-letter country code stored on each new event. |
| `EVENTLOG_DEFAULT_PLACE` | `san-francisco-ca` | Slug of the place (from the `places` table) shown to visitors with no saved home place. |

### Admin and moderation

| Variable | Default | Notes |
| --- | --- | --- |
| `ADMIN_EMAILS` | empty | Comma-separated emails, matched without case. Signup refuses these addresses. Create each admin account with `npm run admin:create`. |
| `REPORT_AUTO_HIDE_THRESHOLD` | `3` | Published events are hidden automatically after this many distinct reports. |

### Ingest agent

| Variable | Default | Notes |
| --- | --- | --- |
| `AGENT_LOOKAHEAD_DAYS` | `60` | How far ahead the agent ingests events, in days. |
| `AGENT_MAX_SUMMARIES_PER_RUN` | `50` | Upper bound on LLM summary calls per run. |
| `SOCRATA_SOURCES_ENABLED` | `true` | King County public events and DCHS calendar. Set `false` to skip both. |
| `SOCRATA_SEATTLE_SOURCE_ENABLED` | `false` | Seattle special event permits. Keep `false` until its portal terms are confirmed. Needs `SOCRATA_SOURCES_ENABLED=true`. |
| `SOCRATA_KING_COUNTY_APP_TOKEN` | empty | **Secret** (optional). Sent as `X-App-Token` to the King County portal. |
| `SOCRATA_SEATTLE_APP_TOKEN` | empty | **Secret** (optional). Sent as `X-App-Token` to the Seattle portal. |
| `ICS_SOURCE_URLS` | empty | Up to 5 iCal feed URLs that you have confirmed you may read. A sixth URL fails the config check. |
| `ANTHROPIC_API_KEY` | empty | **Secret**. Empty disables LLM summaries. |
| `SUMMARY_MODEL` | empty | Model ID. Required when `ANTHROPIC_API_KEY` is set. |

### Cache purge

| Variable | Default | Notes |
| --- | --- | --- |
| `REVALIDATE_SECRET` | empty | **Secret**. Bearer token for `POST /api/revalidate`. Empty disables that endpoint (it returns 404). Use a long random value. |

### Docker Compose only

| Variable | Notes |
| --- | --- |
| `POSTGRES_PASSWORD` | **Secret**. Password for the `eventlog` database user in `docker-compose.yml`. Not read by the app. |
| `EVENTLOG_DB_PORT` | Host port for the compose Postgres. Default `5432`. |

## Database setup

Create a dedicated role and database. Replace the password with one from your secret store.

```sql
CREATE ROLE eventlog LOGIN PASSWORD '<strong password>';
CREATE DATABASE eventlog OWNER eventlog;
```

Set `DATABASE_URL` to `postgres://eventlog:<password>@<host>:5432/eventlog`. Use TLS to the database when it is
on another machine, for example with `?sslmode=require`.

## Migrations

Migrations are plain SQL files in `src/db/migrations`. The runner (`scripts/migrate.ts`) applies them in filename
order, under an advisory lock, and records each one in `schema_migrations`. Run it before each start after an
upgrade:

```sh
npm run db:migrate
```

Migrations 0001 to 0003 exist in this release. Running the command again applies nothing new.

## Build and start

```sh
npm ci
npm run build
npm run start
```

`npm run start` serves on port 3000. `npm run build` does not read the database, so the database must be reachable
when the server starts serving requests. The sitemap queries it on its first request.

Run the service under a process manager (systemd, for example) as a user that is not root. Put the `.env` file
where only that user can read it.

## Reverse proxy and TLS

The reverse proxy or CDN in front of the app must:

1. Terminate TLS. The app sends `Strict-Transport-Security` but does not serve HTTPS itself.
2. Forward the `Host` header unchanged.
3. Append the client address to `X-Forwarded-For`. The app uses the rightmost entry, which is the one the proxy
   wrote. Use one proxy hop that appends, for example nginx:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

If the proxy sends neither header, the app cannot see client addresses, and every such request shares one rate-limit
bucket named `unknown`. Five signups in an hour would then block signups for every visitor.
If no proxy overwrites these headers at all, the app trusts the `X-Forwarded-For` value that the client sends. A client
can then pick its own bucket by sending a new value on each request, which bypasses the per-IP limits. The per-account
limits still apply: login per normalized email, and reactions per user.

If a CDN sits in front of the proxy, make sure the CDN also appends the client address. Otherwise the app sees the
CDN's address as every client.

The CDN must honour `s-maxage`. See the Caching section of the README for the windows.

## Ingest agent

The agent fetches events from the configured sources and writes them to the database. It must run on the server,
not on user computers, because it needs the same database and secrets as the app, and it should run on a schedule
that does not depend on anyone's machine being on.

Run it as the same non-root user, with the same environment. It runs one cycle and exits. Exit code 0 means
success or a partial run, which is recorded in `agent_runs`. Exit code 1 means the cycle threw.

Cron, every six hours (in `/etc/cron.d/eventlog-agent`):

```sh
0 */6 * * * eventlog cd /srv/eventlog && npm run agent:run >> /var/log/eventlog-agent.log 2>&1
```

systemd timer, every six hours. Put the same variables in `/etc/eventlog/eventlog.env` (readable by root and
`eventlog` only):

```ini
# /etc/systemd/system/eventlog-agent.service
[Unit]
Description=EventLog ingest agent

[Service]
Type=oneshot
User=eventlog
WorkingDirectory=/srv/eventlog
EnvironmentFile=/etc/eventlog/eventlog.env
ExecStart=/usr/bin/npm run agent:run
```

```ini
# /etc/systemd/system/eventlog-agent.timer
[Unit]
Description=Run the EventLog ingest agent every six hours

[Timer]
OnCalendar=*-*-* 00/6:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

Enable it with `systemctl enable --now eventlog-agent.timer`.

Set `APP_BASE_URL` and `REVALIDATE_SECRET` for the agent. After each run, the agent calls the revalidate endpoint
so new events appear without waiting for the 60-second listing window.

## Revalidate endpoint

`POST /api/revalidate` expires cached listing and event pages. It is for the agent and for operators. It is not
for browsers.

- Header: `Authorization: Bearer <REVALIDATE_SECRET>`
- Body: JSON `{"tags":["events:list"]}`. Each tag is either `events:list` or `event:<event id>`, with a UUID. Up
  to 50 tags per request.

```sh
curl -i -X POST https://events.example.org/api/revalidate \
  -H "Authorization: Bearer $REVALIDATE_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"tags":["events:list"]}'
```

| Status | Meaning |
| --- | --- |
| `204` | The tags were expired on this server process. |
| `400` | The body is not JSON or names a tag that is not allowed. |
| `401` | The bearer token is wrong or missing. |
| `404` | `REVALIDATE_SECRET` is empty, so the endpoint is off. |

The call reaches one Node process. With several servers, each process must receive the call. See "Rate limiting and
more than one server" for the same limit.

## Backups

The app stores no uploaded files. Everything it keeps is in PostgreSQL, so back up the database.

Take a custom-format dump on a schedule, for example nightly:

```sh
pg_dump -Fc --dbname "$DATABASE_URL" --file "/backups/eventlog-$(date +%F).dump"
```

Test restores regularly. Restore into a scratch database, not the live one:

```sh
createdb eventlog_restore_test
pg_restore --clean --if-exists --dbname eventlog_restore_test "/backups/eventlog-<date>.dump"
psql eventlog_restore_test -c "SELECT count(*) FROM events;"
dropdb eventlog_restore_test
```

Keep the dumps off the server, in encrypted storage. A dump contains password hashes and session token hashes, so
treat it as sensitive. Keep a retention policy that fits your needs, for example 7 daily and 4 weekly dumps. Back up
the `.env` file or the secret store entries separately and securely. The dumps do not include them.

## Rate limiting and more than one server

Signup, login, and reaction requests are limited per IP address and, for login, per email address. The limits are
in `src/lib/ratelimit/policy.ts`. The counters live in memory in each Node process (`src/lib/ratelimit/limiter.ts`).

A single server keeps one count per key. A restart clears the counts. With several servers, each process keeps its
own count, so a client can make the limit times the number of processes in attempts.

To use a shared store:

1. Implement `RateLimitStore` (`src/lib/ratelimit/limiter.ts`) over the shared store. The one method is
   `hit(key, windowMs, now)`, which records one hit and returns `{ count, resetAt }`. Back it with Redis
   (`INCR` plus an expiry) or with a Postgres table that uses `INSERT ... ON CONFLICT`.
2. Change the export in `src/lib/ratelimit/index.ts` to the new store. The callers in the actions do not change.
3. Test the change with the two-server check above.

## Content Security Policy

The policy in `next.config.ts` allows `'unsafe-inline'` for scripts and styles. Next.js puts its runtime bootstrap
inline in the page, so a policy without it would block the app. A nonce-based policy would need the proxy file
(`proxy.ts`) and dynamic rendering on every page. That would end the cached event pages and the CDN caching that the
Caching section of the README depends on. This release therefore keeps the static policy. Moving to nonces is an
open item in [open-items.md](open-items.md).

`'unsafe-eval'` appears only in development. `upgrade-insecure-requests` appears only in production.

## Progressive web app and HTTPS

Installing EventLog as an app (the manifest, the service worker, and the Install app button) requires the site to be
served over HTTPS. Browsers ignore the service worker over plain HTTP, so install and the offline page do not work there.
Localhost is exempt for development. The TLS termination described in "Reverse proxy and TLS" satisfies this requirement.
The app sets no `Cache-Control` header on `/sw.js`, so the reverse proxy must not add one to it either.

## Verifying the deployment

```sh
curl -sI https://events.example.org/ | grep -iE 'content-security-policy|strict-transport|x-content-type|x-frame|referrer-policy|permissions-policy|cache-control'
curl -sI https://events.example.org/ | grep -i x-powered-by || echo "no X-Powered-By header"
```

The first command should list all six security headers and `Cache-Control: public, s-maxage=60` on `/`.
