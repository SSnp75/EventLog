import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  haversineKm,
  mapTicketmasterSegment,
  withinLookahead,
  withinRadius,
} from '@/agent/normalize'
import { fetchIcsEvents } from '@/agent/sources/ics'
import { fetchTicketmasterEvents } from '@/agent/sources/ticketmaster'
import placesFixture from '../fixtures/ticketmaster-places.json'

const NOW = new Date('2030-01-01T00:00:00Z')
const SF = { lat: 37.7749, lng: -122.4194 }

// Discovery API response with one usable event and one with no start time (skipped).
const ticketmasterFixture = {
  _embedded: {
    events: [
      {
        id: 'Z7r9jZa0abc',
        name: 'Jazz Night at the Park',
        url: 'https://www.ticketmaster.com/event/Z7r9jZa0abc',
        dates: { start: { dateTime: '2030-06-14T02:30:00Z', localDate: '2030-06-13' } },
        classifications: [{ segment: { name: 'Music' }, genre: { name: 'Jazz' } }],
        images: [
          { url: 'https://s1.example.com/small.jpg', width: 205 },
          { url: 'https://s1.example.com/large.jpg', width: 1024 },
        ],
        _embedded: {
          venues: [
            {
              name: 'Golden Gate Park Bandshell',
              address: { line1: 'Music Concourse Dr' },
              city: { name: 'San Francisco' },
              location: { longitude: '-122.4602', latitude: '37.7694' },
            },
          ],
        },
      },
      {
        id: 'no-start',
        name: 'Undated event',
        dates: { start: { localDate: '2030-06-15' } },
      },
    ],
  },
}

const icsFixture = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//EventLog Test//EN',
  'BEGIN:VEVENT',
  'UID:farmers-market-2030-06-08@example.org',
  'DTSTAMP:20300101T000000Z',
  'DTSTART:20300608T170000Z',
  'DTEND:20300608T200000Z',
  'SUMMARY:Farmers market',
  'LOCATION:Civic Center Plaza',
  'URL:https://example.org/market',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:cancelled@example.org',
  'DTSTAMP:20300101T000000Z',
  'DTSTART:20300610T170000Z',
  'SUMMARY:Cancelled meetup',
  'STATUS:CANCELLED',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:no-title@example.org',
  'DTSTAMP:20300101T000000Z',
  'DTSTART:20300611T170000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:past@example.org',
  'DTSTAMP:20300101T000000Z',
  'DTSTART:20200101T170000Z',
  'DTEND:20200101T180000Z',
  'SUMMARY:Old event',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('fetchTicketmasterEvents', () => {
  it('builds the Discovery request and maps the fixture to the stored fields', async () => {
    const requests: string[] = []
    const fetchImpl = vi.fn(async (url: string) => {
      requests.push(url)
      return jsonResponse(ticketmasterFixture)
    })

    const events = await fetchTicketmasterEvents({
      apiKey: 'test-key',
      lat: SF.lat,
      lng: SF.lng,
      radiusKm: 40,
      from: NOW,
      to: new Date('2030-03-02T00:00:00.123Z'),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    const requested = new URL(requests[0] ?? '')
    expect(requested.origin + requested.pathname).toBe(
      'https://app.ticketmaster.com/discovery/v2/events.json',
    )
    expect(requested.searchParams.get('apikey')).toBe('test-key')
    expect(requested.searchParams.get('latlong')).toBe('37.7749,-122.4194')
    expect(requested.searchParams.get('radius')).toBe('40')
    expect(requested.searchParams.get('unit')).toBe('km')
    expect(requested.searchParams.get('startDateTime')).toBe('2030-01-01T00:00:00Z')
    expect(requested.searchParams.get('endDateTime')).toBe('2030-03-02T00:00:00Z')
    expect(requested.searchParams.get('size')).toBe('100')
    expect(requested.searchParams.get('sort')).toBe('relevance,desc')

    expect(events).toEqual([
      {
        source: 'ticketmaster',
        externalId: 'Z7r9jZa0abc',
        title: 'Jazz Night at the Park',
        category: 'music',
        startsAt: new Date('2030-06-14T02:30:00Z'),
        endsAt: null,
        venueName: 'Golden Gate Park Bandshell',
        address: 'Music Concourse Dr',
        city: 'San Francisco',
        region: null,
        countryCode: null,
        latitude: 37.7694,
        longitude: -122.4602,
        sourceUrl: 'https://www.ticketmaster.com/event/Z7r9jZa0abc',
        imageUrl: 'https://s1.example.com/large.jpg',
        sourceScore: 1,
      },
    ])
  })

  it('throws on a non-2xx response without putting the URL in the message', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 429 }))

    const failure = fetchTicketmasterEvents({
      apiKey: 'secret-key',
      lat: SF.lat,
      lng: SF.lng,
      radiusKm: 40,
      from: NOW,
      to: NOW,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    const error = await failure.then(
      () => new Error('expected a failure'),
      (caught: unknown) => caught,
    )
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('Ticketmaster request failed with HTTP 429')
    expect((error as Error).message).not.toContain('secret-key')
  })
})

describe('fetchIcsEvents', () => {
  it('keeps only usable, current events and maps their fields', async () => {
    const fetchImpl = vi.fn(async () => new Response(icsFixture, { status: 200 }))

    const result = await fetchIcsEvents({
      urls: ['https://calendar.example.org/feed.ics'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
    })

    expect(result.failedCount).toBe(0)
    expect(result.events).toEqual([
      {
        source: 'ics',
        externalId: 'farmers-market-2030-06-08@example.org',
        title: 'Farmers market',
        category: 'community',
        startsAt: new Date('2030-06-08T17:00:00Z'),
        endsAt: new Date('2030-06-08T20:00:00Z'),
        venueName: 'Civic Center Plaza',
        address: null,
        city: null,
        region: null,
        countryCode: null,
        latitude: null,
        longitude: null,
        sourceUrl: 'https://example.org/market',
        imageUrl: null,
        sourceScore: null,
      },
    ])
  })

  it('counts a failing feed and still returns the other feeds', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('gone', { status: 404 }))
      .mockResolvedValueOnce(new Response(icsFixture, { status: 200 }))

    const result = await fetchIcsEvents({
      urls: ['https://a.example.org/missing.ics', 'https://b.example.org/feed.ics'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
    })

    expect(result.failedCount).toBe(1)
    expect(result.events).toHaveLength(1)
  })
})

describe('place fixture', () => {
  it('maps venue city, state and country and scores each event by position', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(placesFixture))

    const events = await fetchTicketmasterEvents({
      apiKey: 'test-key',
      lat: SF.lat,
      lng: SF.lng,
      radiusKm: 40,
      from: NOW,
      to: NOW,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    expect(events).toHaveLength(3)
    expect(events[0]).toMatchObject({ city: 'San Francisco', region: 'CA', countryCode: 'US' })
    expect(events[1]).toMatchObject({ city: null, region: null, countryCode: null })
    expect(events.map((event) => event.sourceScore)).toEqual([1, 2 / 3, 1 / 3])
  })
})

describe('category mapping', () => {
  it.each([
    ['Music', 'music'],
    ['Sports', 'sports'],
    ['Arts & Theatre', 'arts'],
    ['Film', 'arts'],
    ['Miscellaneous', 'community'],
    ['Family', 'family'],
    ['Undefined', 'community'],
    ['constructor', 'community'],
    [undefined, 'community'],
  ] as const)('maps %s to %s', (name, category) => {
    expect(mapTicketmasterSegment(name)).toBe(category)
  })
})

describe('distance and window filters', () => {
  it('computes the known San Francisco to Los Angeles distance', () => {
    const la = { lat: 34.0522, lng: -118.2437 }
    expect(Math.abs(haversineKm(SF, la) - 559)).toBeLessThan(3)
  })

  it('keeps an event inside the radius and drops one outside it', () => {
    const oakland = { latitude: 37.8044, longitude: -122.2712 }
    const losAngeles = { latitude: 34.0522, longitude: -118.2437 }
    expect(withinRadius(oakland, SF, 40)).toBe(true)
    expect(withinRadius(losAngeles, SF, 40)).toBe(false)
    expect(withinRadius({ latitude: null, longitude: null }, SF, 40)).toBe(false)
  })

  it('keeps an event starting within the lookahead and drops one outside it or in the past', () => {
    const day = 24 * 60 * 60 * 1000
    expect(withinLookahead(new Date(NOW.getTime() + day), NOW, 60)).toBe(true)
    expect(withinLookahead(new Date(NOW.getTime() + 61 * day), NOW, 60)).toBe(false)
    expect(withinLookahead(new Date(NOW.getTime() - day), NOW, 60)).toBe(false)
  })
})
