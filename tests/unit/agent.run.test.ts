import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAgentCycle } from '@/agent/run'
import { summaryHash, type SummaryClient } from '@/agent/summarize'
import type { AgentEventRow, AgentRunRecord, AgentStore, SummaryCandidate } from '@/agent/store'
import type { Place } from '@/lib/places/place'
import { parseConfig, type Config } from '@/lib/config'
import { classifyScope } from '@/lib/location/scope'

const NOW = new Date('2030-06-01T00:00:00Z')

const BASE_ENV: Record<string, string> = {
  DATABASE_URL: 'postgres://eventlog:eventlog@localhost:5432/eventlog',
  APP_BASE_URL: 'https://eventlog.example.com',
  EVENTLOG_LOCALITY_NAME: 'San Francisco, CA',
  EVENTLOG_LOCALITY_TIMEZONE: 'America/Los_Angeles',
  EVENTLOG_LOCALITY_LAT: '37.7749',
  EVENTLOG_LOCALITY_LNG: '-122.4194',
  EVENTLOG_RADIUS_KM: '40',
  // Off in these tests so no run reads a live open-data host. The Socrata block turns it on.
  SOCRATA_SOURCES_ENABLED: 'false',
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

const SF_PLACE: Place = {
  id: 'place-sf',
  slug: 'san-francisco-ca',
  name: 'San Francisco, CA',
  region: 'CA',
  countryCode: 'US',
  latitude: 37.7749,
  longitude: -122.4194,
  timeZone: 'America/Los_Angeles',
}

const CHICAGO_PLACE: Place = {
  id: 'place-chi',
  slug: 'chicago-il',
  name: 'Chicago, IL',
  region: 'IL',
  countryCode: 'US',
  latitude: 41.8781,
  longitude: -87.6298,
  timeZone: 'America/Chicago',
}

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

// Discovery stand-in. Each event is placed at the search centre, so it always passes the radius check.
// An event can set its own venue coordinates. Without them, the venue sits at the search centre.
type DiscoveryEvent = { id: string; name: string; startsAt: string; venueName: string; latitude?: string; longitude?: string }

function discoveryResponse(url: string, events: DiscoveryEvent[]): Response {
  const [lat, lng] = (new URL(url).searchParams.get('latlong') ?? '').split(',')
  const body = {
    _embedded: {
      events: events.map((event) => ({
        id: event.id,
        name: event.name,
        dates: { start: { dateTime: event.startsAt } },
        classifications: [{ segment: { name: 'Music' } }],
        _embedded: {
          venues: [
            {
              name: event.venueName,
              location: { latitude: event.latitude ?? lat, longitude: event.longitude ?? lng },
            },
          ],
        },
      })),
    },
  }
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

function discoveryFetch(
  events: DiscoveryEvent[],
  ics: string | null = null,
) {
  return vi.fn(async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('/api/revalidate')) {
      return new Response(null, { status: 204 })
    }
    if (href.includes('ticketmaster.com')) {
      return discoveryResponse(href, events)
    }
    return new Response(ics ?? ICS_FEED, { status: 200 })
  })
}

function memoryStore(candidates: SummaryCandidate[] = [], places: Place[] = [SF_PLACE, CHICAGO_PLACE]) {
  const upserted: AgentEventRow[] = []
  const summaries: { id: string; summary: string; hash: string }[] = []
  const runs: AgentRunRecord[] = []
  const alsoListed: { id: string; provider: string }[] = []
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
    listPlaces: vi.fn(async () => places),
    listAgentEventsInWindow: vi.fn(async () => []),
    addAlsoListedBy: vi.fn(async (id: string, provider: string) => {
      alsoListed.push({ id, provider })
    }),
  }
  return { store, upserted, summaries, runs, alsoListed }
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

describe('runAgentCycle with two iCal feeds', () => {
  const FEED_A = 'https://feed-a.example/calendar.ics'
  const FEED_B = 'https://feed-b.example/calendar.ics'

  // Serves the two fixture feeds, which both list the same jazz night 5 minutes apart.
  function twoFeedFetch() {
    const bodies: Record<string, string> = {
      [FEED_A]: readFileSync(new URL('../fixtures/ics/jazz-park-feed-a.ics', import.meta.url), 'utf8'),
      [FEED_B]: readFileSync(new URL('../fixtures/ics/jazz-park-feed-b.ics', import.meta.url), 'utf8'),
    }
    return vi.fn(async (url: string | URL | Request) => {
      const body = bodies[String(url)]
      return body === undefined ? new Response('not found', { status: 404 }) : new Response(body, { status: 200 })
    })
  }

  it('stores the shared event once, from the first feed, with no also_listed_by entry', async () => {
    const fetchImpl = twoFeedFetch()
    const { store, upserted } = memoryStore()
    const result = await runAgentCycle({
      config: configWith({ ICS_SOURCE_URLS: `${FEED_A},${FEED_B}` }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })

    const jazzRows = upserted.filter((row) => row.title === 'Jazz Night at the Park')
    expect(jazzRows).toHaveLength(1)
    expect(jazzRows[0]).toMatchObject({ provider: 'ics', externalId: 'ics:jazz-a-2030-06-14@fixture.example', alsoListedBy: [] })
    expect(upserted.map((row) => row.externalId).sort()).toEqual([
      'ics:jazz-a-2030-06-14@fixture.example',
      'ics:piano-b-2030-06-21@fixture.example',
    ])
    expect(result.status).toBe('ok')
  })
})

// Serves the three Socrata fixtures by dataset id. An override replaces one dataset's response.
const SOCRATA_FIXTURES: Record<string, string> = {
  'ixih-h5vd': 'king-county-public-events.json',
  'ihej-kxp4': 'king-county-dchs-calendar.json',
  'dm95-f8w5': 'seattle-special-event-permits.json',
}

function socrataFetch(overrides: Record<string, () => Response> = {}) {
  return vi.fn(async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('/api/revalidate')) {
      return new Response(null, { status: 204 })
    }
    const key = Object.keys(SOCRATA_FIXTURES).find((id) => href.includes(`/resource/${id}.json`))
    if (key === undefined) {
      return new Response('not found', { status: 404 })
    }
    const override = overrides[key]
    if (override) {
      return override()
    }
    const body = readFileSync(new URL(`../fixtures/socrata/${SOCRATA_FIXTURES[key]}`, import.meta.url), 'utf8')
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } })
  })
}

describe('runAgentCycle with the Socrata datasets', () => {
  const socrataOn = { SOCRATA_SOURCES_ENABLED: 'true' }
  const seattleOn = { ...socrataOn, SOCRATA_SEATTLE_SOURCE_ENABLED: 'true' }

  it('skips the Seattle permit dataset by default and stores only the King County rows', async () => {
    const fetchImpl = socrataFetch()
    const { store, upserted, runs } = memoryStore()
    const result = await runAgentCycle({
      config: configWith(socrataOn),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
      socrataCrawlDelayMs: 0,
    })
    expect(result.status).toBe('ok')
    expect(runs[0]?.status).toBe('ok')
    expect(upserted.some((row) => row.externalId.startsWith('socrata:dm95-f8w5:'))).toBe(false)
    expect(upserted.some((row) => row.title.includes('permit'))).toBe(false)
    expect(upserted.some((row) => row.title === 'Fixture Library Story Hour')).toBe(true)
  })

  it('stores the shared King County event once, with the first dataset kept, and the permit as a permit application', async () => {
    const fetchImpl = socrataFetch()
    const { store, upserted, runs } = memoryStore()
    const result = await runAgentCycle({
      config: configWith(seattleOn),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
      socrataCrawlDelayMs: 0,
    })
    expect(result.status).toBe('ok')
    expect(runs[0]?.status).toBe('ok')
    expect(upserted.map((row) => row.title).sort()).toEqual([
      'Fixture Family Resource Fair',
      'Fixture Library Story Hour',
      'Fixture Outdoor Concert',
      'Fixture Street Fair (permit application)',
    ])
    const storyHour = upserted.find((row) => row.title === 'Fixture Library Story Hour')
    expect(storyHour).toMatchObject({ provider: 'socrata', city: 'King County, WA', region: 'WA' })
    expect(storyHour?.externalId).toMatch(/^socrata:ixih-h5vd:/)
    expect(upserted.find((row) => row.title.includes('permit'))?.externalId).toBe('socrata:dm95-f8w5:F30JN001')
  })

  it('marks the run partial when one dataset fails and still stores the others', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchImpl = socrataFetch({ 'dm95-f8w5': () => new Response('nope', { status: 500 }) })
    const { store, upserted, runs } = memoryStore()
    const result = await runAgentCycle({
      config: configWith(seattleOn),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
      socrataCrawlDelayMs: 0,
    })
    expect(result.status).toBe('partial')
    expect(runs[0]?.error).toBe('socrata(dm95-f8w5): HTTP 500')
    expect(upserted.map((row) => row.title)).toContain('Fixture Library Story Hour')
    expect(upserted.some((row) => row.title.includes('permit'))).toBe(false)
  })

  it('keeps the app token out of the recorded run error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchImpl = socrataFetch({
      'ixih-h5vd': () => {
        throw new Error('connection reset while using kc-secret-token')
      },
    })
    const { store, runs } = memoryStore()
    await runAgentCycle({
      config: configWith({ ...socrataOn, SOCRATA_KING_COUNTY_APP_TOKEN: 'kc-secret-token' }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
      socrataCrawlDelayMs: 0,
    })
    expect(runs[0]?.error).toContain('socrata(ixih-h5vd)')
    expect(runs[0]?.error).not.toContain('kc-secret-token')
  })
  it('waits one second between Socrata dataset requests, as the robots.txt Crawl-delay asks', async () => {
    vi.useFakeTimers()
    try {
      const serve = socrataFetch()
      const resourceTimes: number[] = []
      const fetchImpl = vi.fn(async (url: string | URL | Request) => {
        if (String(url).includes('/resource/')) {
          resourceTimes.push(Date.now())
        }
        return serve(url)
      })
      const { store, upserted } = memoryStore()
      const run = runAgentCycle({
        config: configWith(seattleOn),
        fetchImpl: fetchImpl as unknown as typeof fetch,
        now: NOW,
        llm: null,
        store,
      })
      await vi.runAllTimersAsync()
      const result = await run
      expect(result.status).toBe('ok')
      expect(upserted.length).toBe(4)
      expect(resourceTimes).toHaveLength(3)
      expect(resourceTimes[1]! - resourceTimes[0]!).toBeGreaterThanOrEqual(1000)
      expect(resourceTimes[2]! - resourceTimes[1]!).toBeGreaterThanOrEqual(1000)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('runAgentCycle with places', () => {
  const tmOnly = { TICKETMASTER_API_KEY: 'tm-test-key' }
  const jazz = {
    id: 'TM-JAZZ',
    name: 'Jazz Night at the Park',
    startsAt: '2030-06-14T02:30:00Z',
    venueName: 'Golden Gate Park Bandshell',
  }

  it('fetches Ticketmaster once per place, each with that place coordinates', async () => {
    const fetchImpl = discoveryFetch([jazz])
    const { store } = memoryStore()

    await runAgentCycle({
      config: configWith(tmOnly),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })

    const latlongs = fetchImpl.mock.calls
      .map(([url]) => String(url))
      .filter((href) => href.includes('ticketmaster.com'))
      .map((href) => new URL(href).searchParams.get('latlong'))
    expect(latlongs).toEqual(['37.7749,-122.4194', '41.8781,-87.6298'])
  })

  it('upserts an event returned by both places once', async () => {
    const fetchImpl = discoveryFetch([jazz])
    const { store, upserted } = memoryStore()

    await runAgentCycle({
      config: configWith(tmOnly),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })

    expect(upserted.filter((row) => row.externalId === 'ticketmaster:TM-JAZZ')).toHaveLength(1)
  })

  it('stores a cross-source duplicate once, with the other provider in alsoListedBy', async () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:jazz-park@example.org',
      'DTSTAMP:20300101T000000Z',
      'DTSTART:20300614T023000Z',
      'SUMMARY:Jazz night at the park',
      'LOCATION:Golden Gate Park Bandshell',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    const fetchImpl = discoveryFetch([jazz], ics)
    const { store, upserted } = memoryStore()

    const result = await runAgentCycle({
      config: configWith({ ...tmOnly, ICS_SOURCE_URLS: 'https://calendar.example.org/feed.ics' }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })

    expect(result.status).toBe('ok')
    expect(upserted).toHaveLength(1)
    expect(upserted[0]?.provider).toBe('ticketmaster')
    expect(upserted[0]?.alsoListedBy).toEqual(['ics'])
  })

  it('stores a Ticketmaster event about 100 km away and classifies it regional', async () => {
    // 0.9 degrees of latitude is about 100 km north of the San Francisco place.
    const northOfSf = { ...jazz, id: 'TM-NORTH', latitude: '38.6749', longitude: '-122.4194' }
    const fetchImpl = discoveryFetch([northOfSf])
    const { store, upserted } = memoryStore()
    await runAgentCycle({
      config: configWith(tmOnly),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })
    const row = upserted.find((stored) => stored.externalId === 'ticketmaster:TM-NORTH')
    expect(row && classifyScope(row, SF_PLACE)).toBe('regional')
  })

  it('makes no Ticketmaster request when the places list is empty', async () => {
    const fetchImpl = routedFetch()
    const { store, runs } = memoryStore([], [])

    const result = await runAgentCycle({
      config: configWith(tmOnly),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
      llm: null,
      store,
    })

    const ticketmasterCalls = fetchImpl.mock.calls.filter(([url]) => String(url).includes('ticketmaster.com'))
    expect(ticketmasterCalls).toHaveLength(0)
    expect(result.status).toBe('ok')
    expect(runs[0]?.error).toBeNull()
  })
})
