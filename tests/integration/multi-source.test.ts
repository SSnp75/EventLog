import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { getSql } from '@/db/client'
import { runAgentCycle } from '@/agent/run'
import { postgresAgentStore } from '@/agent/store'
import { parseConfig } from '@/lib/config'

// Two feeds that both list the same jazz night, plus one piano recital that only feed B lists.
// Feeds are served from fixtures. No request leaves the test process.
const sql = getSql()
const NOW = new Date('2030-06-01T00:00:00Z')
const FEED_A = 'https://feed-a.example/calendar.ics'
const FEED_B = 'https://feed-b.example/calendar.ics'
const SHARED_UID = 'ics:jazz-a-2030-06-14@fixture.example'
const UNIQUE_UID = 'ics:piano-b-2030-06-21@fixture.example'

const config = parseConfig({
  DATABASE_URL: process.env.DATABASE_URL,
  APP_BASE_URL: 'https://eventlog.example.com',
  EVENTLOG_LOCALITY_NAME: 'San Francisco, CA',
  EVENTLOG_LOCALITY_TIMEZONE: 'America/Los_Angeles',
  EVENTLOG_LOCALITY_LAT: '37.7749',
  EVENTLOG_LOCALITY_LNG: '-122.4194',
  EVENTLOG_RADIUS_KM: '40',
  ICS_SOURCE_URLS: `${FEED_A},${FEED_B}`,
  TICKETMASTER_API_KEY: '',
  SOCRATA_SOURCES_ENABLED: 'false',
})

function feedFetch() {
  const bodies: Record<string, string> = {
    [FEED_A]: readFileSync(new URL('../fixtures/ics/jazz-park-feed-a.ics', import.meta.url), 'utf8'),
    [FEED_B]: readFileSync(new URL('../fixtures/ics/jazz-park-feed-b.ics', import.meta.url), 'utf8'),
  }
  return vi.fn(async (url: string | URL | Request) => {
    const body = bodies[String(url)]
    return body === undefined ? new Response('not found', { status: 404 }) : new Response(body, { status: 200 })
  })
}

function runCycle(fetchImpl: ReturnType<typeof feedFetch>) {
  return runAgentCycle({
    config,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    now: NOW,
    llm: null,
    store: postgresAgentStore,
  })
}

async function fixtureRows() {
  return sql<{ external_id: string; status: string }[]>`
    SELECT external_id, status FROM events
    WHERE source = 'agent' AND external_id LIKE 'ics:%@fixture.example'
    ORDER BY external_id
  `
}

afterAll(async () => {
  await sql`DELETE FROM events WHERE source = 'agent' AND external_id LIKE 'ics:%@fixture.example'`
  await sql`DELETE FROM agent_runs WHERE started_at = ${NOW}`
  await sql.end()
})

describe('two iCal feeds ingested into Postgres', () => {
  it('stores the shared event once and the unique event once', async () => {
    const result = await runCycle(feedFetch())

    expect(result.status).toBe('ok')
    const rows = await fixtureRows()
    expect(rows.map((row) => row.external_id)).toEqual([SHARED_UID, UNIQUE_UID])
  })

  it('adds no rows on a second run and keeps an admin hide', async () => {
    await sql`UPDATE events SET status = 'hidden' WHERE external_id = ${SHARED_UID}`

    await runCycle(feedFetch())

    const rows = await fixtureRows()
    expect(rows).toEqual([
      { external_id: SHARED_UID, status: 'hidden' },
      { external_id: UNIQUE_UID, status: 'published' },
    ])
  })
})
