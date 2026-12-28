import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { fetchSocrataEvents, parsePacificTime, SOCRATA_DATASETS } from '@/agent/sources/socrata'

// Fixtures in tests/fixtures/socrata copy the column names of the live endpoints. No test calls a live host.
const FROM = new Date('2030-05-31T00:00:00Z')
const TO = new Date('2030-07-31T00:00:00Z')

const [publicEvents, dchsCalendar, permits] = SOCRATA_DATASETS

function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/socrata/${name}`, import.meta.url), 'utf8')
}

function stubFetch(body: string, status = 200) {
  return vi.fn(async () => new Response(body, { status, headers: { 'content-type': 'application/json' } }))
}

function fetchOptions(dataset: (typeof SOCRATA_DATASETS)[number], fetchImpl: ReturnType<typeof stubFetch>, appToken = '') {
  return { dataset, appToken, fetchImpl: fetchImpl as unknown as typeof fetch, from: FROM, to: TO }
}

describe('parsePacificTime', () => {
  it('reads a floating time as Pacific local time, on both sides of daylight saving', () => {
    expect(parsePacificTime('2030-01-14T10:00:00.000')?.toISOString()).toBe('2030-01-14T18:00:00.000Z')
    expect(parsePacificTime('2030-06-14T10:00:00.000')?.toISOString()).toBe('2030-06-14T17:00:00.000Z')
  })

  it('returns null for text without a date and time', () => {
    expect(parsePacificTime('not a date')).toBeNull()
  })
})

describe('fetchSocrataEvents request', () => {
  it('reads the dataset endpoint for the window, ordered and capped at 1000 rows', async () => {
    const fetchImpl = stubFetch('[]')
    await fetchSocrataEvents(fetchOptions(publicEvents, fetchImpl))
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit]
    expect(url.origin).toBe('https://data.kingcounty.gov')
    expect(url.pathname).toBe('/resource/ixih-h5vd.json')
    expect(url.searchParams.get('$where')).toBe(
      "start_time >= '2030-05-31T00:00:00' AND start_time <= '2030-07-31T00:00:00'",
    )
    expect(url.searchParams.get('$order')).toBe('start_time')
    expect(url.searchParams.get('$limit')).toBe('1000')
    expect(init.headers).toEqual({ accept: 'application/json' })
  })

  it('sends the portal app token in X-App-Token when one is set', async () => {
    const fetchImpl = stubFetch('[]')
    await fetchSocrataEvents(fetchOptions(permits, fetchImpl, 'portal-token'))
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit]
    expect(url.hostname).toBe('data.seattle.gov')
    expect(url.searchParams.get('$where')).toContain('event_start_date >= ')
    expect(init.headers).toEqual({ accept: 'application/json', 'X-App-Token': 'portal-token' })
  })
})

describe('fetchSocrataEvents King County rows', () => {
  it('maps a row to a community event with GeoJSON coordinates read as latitude and longitude', async () => {
    const events = await fetchSocrataEvents(fetchOptions(publicEvents, stubFetch(fixture('king-county-public-events.json'))))
    expect(events[0]).toMatchObject({
      source: 'socrata',
      externalId: expect.stringMatching(/^ixih-h5vd:[0-9a-f]{16}$/),
      title: 'Fixture Library Story Hour',
      category: 'community',
      venueName: 'Fixture Central Library',
      latitude: 47.6062,
      longitude: -122.3321,
      sourceUrl: 'https://example.org/fixture/story-hour',
      sourceScore: null,
    })
    expect(events[0]?.startsAt.toISOString()).toBe('2030-06-14T17:00:00.000Z')
    expect(events[0]?.endsAt?.toISOString()).toBe('2030-06-14T18:00:00.000Z')
  })

  it('uses the dataset page as the source link and no venue when the row has neither', async () => {
    const events = await fetchSocrataEvents(fetchOptions(publicEvents, stubFetch(fixture('king-county-public-events.json'))))
    expect(events[1]).toMatchObject({ title: 'Fixture Outdoor Concert', venueName: null, sourceUrl: publicEvents?.pageUrl })
  })

  it('skips a row with no name or no start and keeps past rows for the caller to filter by date', async () => {
    const events = await fetchSocrataEvents(fetchOptions(publicEvents, stubFetch(fixture('king-county-public-events.json'))))
    expect(events.map((event) => event.title)).toEqual([
      'Fixture Library Story Hour',
      'Fixture Outdoor Concert',
      'Fixture Past Event',
    ])
  })

  it('builds the DCHS calendar external ids under its own dataset key', async () => {
    const events = await fetchSocrataEvents(fetchOptions(dchsCalendar, stubFetch(fixture('king-county-dchs-calendar.json'))))
    expect(events).toHaveLength(2)
    expect(events.every((event) => event.externalId.startsWith('ihej-kxp4:'))).toBe(true)
  })
})

describe('fetchSocrataEvents King County test rows', () => {
  const mockRow = (event_name: string) => ({
    start_time: '2030-06-14T10:00:00.000',
    end_time: '2030-06-14T11:00:00.000',
    event_name,
    location_name: 'Mock Hall',
    url: 'https://example.org/mock',
  })

  it('skips a "Hello World" test row and keeps a normal row', async () => {
    const body = JSON.stringify([mockRow('Hello World'), mockRow('Mock Community Picnic')])
    const events = await fetchSocrataEvents(fetchOptions(publicEvents, stubFetch(body)))
    expect(events.map((event) => event.title)).toEqual(['Mock Community Picnic'])
  })

  it('keeps a row whose title only contains the test title', async () => {
    const body = JSON.stringify([mockRow('Hello World Festival')])
    const events = await fetchSocrataEvents(fetchOptions(publicEvents, stubFetch(body)))
    expect(events.map((event) => event.title)).toEqual(['Hello World Festival'])
  })

  it('does not apply the title list to the DCHS calendar', async () => {
    const body = JSON.stringify([mockRow('Hello World')])
    const events = await fetchSocrataEvents(fetchOptions(dchsCalendar, stubFetch(body)))
    expect(events.map((event) => event.title)).toEqual(['Hello World'])
  })
})

describe('fetchSocrataEvents permit rows', () => {
  it('labels a permit as a permit application and uses the permit number as the id', async () => {
    const events = await fetchSocrataEvents(fetchOptions(permits, stubFetch(fixture('seattle-special-event-permits.json'))))
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      externalId: 'dm95-f8w5:F30JN001',
      title: 'Fixture Street Fair (permit application)',
      venueName: 'Queen Anne',
      latitude: null,
      longitude: null,
      sourceUrl: permits?.pageUrl,
    })
  })
})

describe('fetchSocrataEvents failures', () => {
  it('throws with the HTTP status when the request fails', async () => {
    await expect(fetchSocrataEvents(fetchOptions(publicEvents, stubFetch('nope', 500)))).rejects.toThrow('HTTP 500')
  })

  it('throws when the body is not a JSON array', async () => {
    await expect(fetchSocrataEvents(fetchOptions(publicEvents, stubFetch('{"error":true}')))).rejects.toThrow(
      'not a JSON array',
    )
  })
})

describe('SOCRATA_DATASETS', () => {
  it('lists the three datasets with their hosts and token settings', () => {
    expect(SOCRATA_DATASETS.map((dataset) => [dataset.key, dataset.host, dataset.tokenSetting])).toEqual([
      ['ixih-h5vd', 'data.kingcounty.gov', 'SOCRATA_KING_COUNTY_APP_TOKEN'],
      ['ihej-kxp4', 'data.kingcounty.gov', 'SOCRATA_KING_COUNTY_APP_TOKEN'],
      ['dm95-f8w5', 'data.seattle.gov', 'SOCRATA_SEATTLE_APP_TOKEN'],
    ])
  })
})
