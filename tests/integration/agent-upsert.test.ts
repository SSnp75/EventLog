import { afterAll, describe, expect, it } from 'vitest'
import { postgresAgentStore, type AgentEventRow } from '@/agent/store'
import { summaryHash } from '@/agent/summarize'
import { getSql } from '@/db/client'

const sql = getSql()
const runId = Date.now()
const externalPrefix = `test:${runId}:`
const slugPrefix = `agent-test-${runId}-`

afterAll(async () => {
  await sql`DELETE FROM events WHERE external_id LIKE ${`${externalPrefix}%`}`
  await sql.end()
})

function agentRow(label: string, overrides: Partial<AgentEventRow> = {}): AgentEventRow {
  return {
    externalId: `${externalPrefix}${label}`,
    provider: 'ticketmaster',
    slug: `${slugPrefix}${label}`,
    title: `Agent ${label}`,
    category: 'music',
    startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    endsAt: null,
    venueName: 'Test Venue',
    address: null,
    city: 'Test City',
    region: null,
    countryCode: 'US',
    latitude: 37.7749,
    longitude: -122.4194,
    sourceUrl: 'https://example.org/event',
    imageUrl: null,
    sourceScore: null,
    alsoListedBy: [],
    ...overrides,
  }
}

async function eventRow(label: string) {
  const [row] = await sql<{ id: string; title: string; status: string }[]>`
    SELECT id, title, status FROM events WHERE external_id = ${`${externalPrefix}${label}`}
  `
  return row
}

describe('agent upsert', () => {
  it('stores a socrata provider row', async () => {
    await postgresAgentStore.upsertAgentEvents([
      agentRow('socrata', { provider: 'socrata', externalId: `${externalPrefix}socrata` }),
    ])
    const [row] = await sql<{ provider: string }[]>`
      SELECT provider FROM events WHERE external_id = ${`${externalPrefix}socrata`}
    `
    expect(row.provider).toBe('socrata')
  })
  it('updates the title on a second upsert with the same external id', async () => {
    await postgresAgentStore.upsertAgentEvents([agentRow('title')])
    await postgresAgentStore.upsertAgentEvents([agentRow('title', { title: 'Agent title changed' })])

    const row = await eventRow('title')
    expect(row.title).toBe('Agent title changed')

    const [count] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM events WHERE external_id = ${`${externalPrefix}title`}
    `
    expect(count.n).toBe(1)
  })

  it.each(['hidden', 'removed'])('keeps an event set to %s after a second upsert', async (status) => {
    const label = `keep-${status}`
    await postgresAgentStore.upsertAgentEvents([agentRow(label)])
    await sql`UPDATE events SET status = ${status} WHERE external_id = ${`${externalPrefix}${label}`}`

    await postgresAgentStore.upsertAgentEvents([agentRow(label, { title: `Changed ${label}` })])

    const row = await eventRow(label)
    expect(row.status).toBe(status)
    expect(row.title).toBe(`Changed ${label}`)
  })

  it('lists an event for a summary only until its summary hash matches the current fields', async () => {
    const label = 'summary'
    await postgresAgentStore.upsertAgentEvents([agentRow(label)])
    const id = (await eventRow(label)).id

    const needsSummary = async () =>
      (await postgresAgentStore.listEventsNeedingSummary(1000)).some((candidate) => candidate.id === id)

    expect(await needsSummary()).toBe(true)

    const candidate = (await postgresAgentStore.listEventsNeedingSummary(1000)).find((c) => c.id === id)
    expect(candidate).toBeDefined()
    await postgresAgentStore.setSummary(id, 'A short test summary.', summaryHash(candidate!))
    expect(await needsSummary()).toBe(false)

    await postgresAgentStore.upsertAgentEvents([agentRow(label, { title: 'Agent summary changed' })])
    expect(await needsSummary()).toBe(true)
  })

  it('keeps also_listed_by when a later upsert changes the title', async () => {
    const label = 'alt-keep'
    await postgresAgentStore.upsertAgentEvents([agentRow(label, { alsoListedBy: ['ics'] })])
    await postgresAgentStore.upsertAgentEvents([agentRow(label, { title: 'Agent alt changed', alsoListedBy: [] })])

    const [row] = await sql<{ also_listed_by: string[] }[]>`
      SELECT also_listed_by FROM events WHERE external_id = ${`${externalPrefix}${label}`}
    `
    expect(row.also_listed_by).toEqual(['ics'])
  })

  it('appends a provider to also_listed_by once', async () => {
    const label = 'alt-append'
    await postgresAgentStore.upsertAgentEvents([agentRow(label)])
    const id = (await eventRow(label)).id

    await postgresAgentStore.addAlsoListedBy(id, 'ics')
    await postgresAgentStore.addAlsoListedBy(id, 'ics')

    const [row] = await sql<{ also_listed_by: string[] }[]>`
      SELECT also_listed_by FROM events WHERE id = ${id}
    `
    expect(row.also_listed_by).toEqual(['ics'])
  })

  it('lists a hidden agent row in the window and leaves its status unchanged', async () => {
    const label = 'window-hidden'
    const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
    await postgresAgentStore.upsertAgentEvents([agentRow(label, { startsAt })])
    const { id } = await eventRow(label)
    await sql`UPDATE events SET status = 'hidden' WHERE id = ${id}`

    const from = new Date(startsAt.getTime() - 24 * 60 * 60 * 1000)
    const to = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000)
    const found = await postgresAgentStore.listAgentEventsInWindow(from, to)
    expect(found.some((row) => row.id === id)).toBe(true)

    const [row] = await sql<{ status: string }[]>`SELECT status FROM events WHERE id = ${id}`
    expect(row.status).toBe('hidden')
  })

  it('lists the six seeded places', async () => {
    const places = await postgresAgentStore.listPlaces()
    expect(places).toHaveLength(6)
  })
})
