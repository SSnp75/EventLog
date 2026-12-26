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
