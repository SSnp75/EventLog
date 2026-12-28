import { afterEach, describe, expect, it, vi } from 'vitest'
import { haversineKm, withinLookahead, withinRadius } from '@/agent/normalize'
import { fetchIcsEvents } from '@/agent/sources/ics'

const NOW = new Date('2030-01-01T00:00:00Z')
const SF = { lat: 37.7749, lng: -122.4194 }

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

afterEach(() => {
  vi.restoreAllMocks()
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
