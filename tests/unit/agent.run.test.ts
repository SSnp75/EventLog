import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAgentCycle } from '@/agent/run'
import { summaryHash, type SummaryClient } from '@/agent/summarize'
import type { AgentEventRow, AgentRunRecord, AgentStore, SummaryCandidate } from '@/agent/store'
import { parseConfig, type Config } from '@/lib/config'
const NOW = new Date('2030-06-01T00:00:00Z')
const BASE_ENV: Record<string, string> = {
  DATABASE_URL: 'postgres://eventlog:eventlog@localhost:5432/eventlog',
  APP_BASE_URL: 'https://eventlog.example.com',
  EVENTLOG_LOCALITY_NAME: 'San Francisco, CA',
  EVENTLOG_LOCALITY_TIMEZONE: 'America/Los_Angeles',
  EVENTLOG_LOCALITY_LAT: '37.7749',
  EVENTLOG_LOCALITY_LNG: '-122.4194',
  EVENTLOG_RADIUS_KM: '40',
}
function configWith(extra: Record<string, string>): Config {
  return parseConfig({ ...BASE_ENV, ...extra })
}
const ICS_FEED = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:market@example.org',
  'DTSTAMP:20300101T000000Z',
  'DTSTART:20300608T170000Z',
  'SUMMARY:Farmers market',
  'LOCATION:Civic Center Plaza',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')
// Routes by URL: the Ticketmaster host returns 500, the calendar feed works, the revalidate route accepts.
function routedFetch() {
  return vi.fn(async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('/api/revalidate')) {
      return new Response(null, { status: 204 })
    }
    if (href.includes('ticketmaster.com')) {
      return new Response('upstream error', { status: 500 })
    }
    return new Response(ICS_FEED, { status: 200 })
  })
}
function memoryStore(candidates: SummaryCandidate[] = []) {
  const upserted: AgentEventRow[] = []
  const summaries: { id: string; summary: string; hash: string }[] = []
  const runs: AgentRunRecord[] = []
  const store: AgentStore = {
    upsertAgentEvents: vi.fn(async (rows: AgentEventRow[]) => {
      upserted.push(...rows)
      return rows.length
    }),
    listEventsNeedingSummary: vi.fn(async (limit: number) => candidates.slice(0, limit)),
    setSummary: vi.fn(async (id: string, summary: string, hash: string) => {
      summaries.push({ id, summary, hash })
    }),
    recordRun: vi.fn(async (run: AgentRunRecord) => {
      runs.push(run)
    }),
  }
  return { store, upserted, summaries, runs }
}
const candidate: SummaryCandidate = {
  id: 'event-1',
  title: 'Jazz Night at the Park',
  startsAt: new Date('2030-06-14T02:30:00.000Z'),
  venueName: 'Golden Gate Park Bandshell',
  address: 'Music Concourse Dr',
  category: 'music',
}
afterEach(() => {
  vi.restoreAllMocks()
})
describe('runAgentCycle with no sources', () => {
  it('records a no_sources run and fetches nothing', async () => {
    const fetchImpl = routedFetch()
    const { store, runs, upserted } = memoryStore()
    const result = await runAgentCycle({
      config: configWith({}),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })
    expect(result.status).toBe('no_sources')
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(upserted).toHaveLength(0)
    expect(runs).toHaveLength(1)
    expect(runs[0]?.status).toBe('no_sources')
  })
})
describe('runAgentCycle with a failing source', () => {
  it('marks the run partial and still upserts the other source', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchImpl = routedFetch()
    const { store, upserted, runs } = memoryStore()
    const result = await runAgentCycle({
      config: configWith({
        TICKETMASTER_API_KEY: 'tm-secret-key',
        ICS_SOURCE_URLS: 'https://calendar.example.org/feed.ics',
      }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })
    expect(result.status).toBe('partial')
    expect(upserted.map((row) => row.externalId)).toEqual(['ics:market@example.org'])
    expect(upserted[0]?.city).toBe('San Francisco, CA')
    expect(runs[0]?.status).toBe('partial')
    expect(runs[0]?.error).toContain('ticketmaster')
    expect(runs[0]?.error).not.toContain('tm-secret-key')
  })
})
describe('runAgentCycle summaries', () => {
  const summaryEnv = {
    ICS_SOURCE_URLS: 'https://calendar.example.org/feed.ics',
    ANTHROPIC_API_KEY: 'sk-test',
    SUMMARY_MODEL: 'test-model',
  }
  it('stores the summary with the hash of the event fields', async () => {
    const llm: SummaryClient = vi.fn(async () => 'A relaxed evening of jazz.')
    const { store, summaries } = memoryStore([candidate])
    const result = await runAgentCycle({
      config: configWith(summaryEnv),
      fetchImpl: routedFetch() as unknown as typeof fetch,
      now: NOW,
      llm,
      store,
    })
    expect(result.summariesWritten).toBe(1)
    expect(summaries).toEqual([
      { id: 'event-1', summary: 'A relaxed evening of jazz.', hash: summaryHash(candidate) },
    ])
    expect(store.listEventsNeedingSummary).toHaveBeenCalledWith(50)
  })
  it('leaves the summary unchanged when the model call fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const llm: SummaryClient = vi.fn(async () => {
      throw new Error('Anthropic request failed with HTTP 500')
    })
    const { store, summaries, runs } = memoryStore([candidate])
    const result = await runAgentCycle({
      config: configWith(summaryEnv),
      fetchImpl: routedFetch() as unknown as typeof fetch,
      now: NOW,
      llm,
      store,
    })
    expect(result.summariesWritten).toBe(0)
    expect(summaries).toHaveLength(0)
    expect(result.status).toBe('ok')
    expect(runs[0]?.status).toBe('ok')
    expect(consoleError).toHaveBeenCalled()
  })
})
describe('runAgentCycle cache purge', () => {
  const icsOnly = { ICS_SOURCE_URLS: 'https://calendar.example.org/feed.ics' }
  it('calls the revalidate route when the base URL and the secret are both set', async () => {
    const fetchImpl = routedFetch()
    const { store } = memoryStore()
    await runAgentCycle({
      config: configWith({ ...icsOnly, REVALIDATE_SECRET: 'purge-secret' }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })
    const purge = fetchImpl.mock.calls.find(([url]) => String(url).includes('/api/revalidate'))
    expect(purge).toBeDefined()
    const [url, init] = purge as unknown as [string, RequestInit]
    expect(url).toBe('https://eventlog.example.com/api/revalidate')
    expect(init.headers).toEqual({
      authorization: 'Bearer purge-secret',
      'content-type': 'application/json',
    })
    expect(JSON.parse(String(init.body))).toEqual({ tags: ['events:list'] })
  })
  it('does not call the revalidate route when the secret is empty', async () => {
    const fetchImpl = routedFetch()
    const { store } = memoryStore()
    await runAgentCycle({
      config: configWith(icsOnly),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })
    const purge = fetchImpl.mock.calls.find(([url]) => String(url).includes('/api/revalidate'))
    expect(purge).toBeUndefined()
  })
})
