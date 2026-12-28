import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchIcsEvents } from '@/agent/sources/ics'

const NOW = new Date('2030-01-01T00:00:00Z')

const FEED_A = 'https://feed-a.example/calendar.ics'
const FEED_B = 'https://feed-b.example/calendar.ics'
const FEED_C = 'https://feed-c.example/calendar.ics'
const FEED_DOWN = 'https://feed-down.example/calendar.ics'

// Serves the fixture files by URL. Any other URL answers HTTP 500.
function fixtureFetch() {
  const bodies: Record<string, string> = {
    [FEED_A]: readFileSync(new URL('../fixtures/ics/jazz-park-feed-a.ics', import.meta.url), 'utf8'),
    [FEED_B]: readFileSync(new URL('../fixtures/ics/jazz-park-feed-b.ics', import.meta.url), 'utf8'),
    [FEED_C]: readFileSync(new URL('../fixtures/ics/farmers-market.ics', import.meta.url), 'utf8'),
  }
  return vi.fn(async (url: string | URL | Request) => {
    const body = bodies[String(url)]
    return body === undefined ? new Response('down', { status: 500 }) : new Response(body, { status: 200 })
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('fetchIcsEvents across several feeds', () => {
  it('returns the current events of every working feed and counts the failed one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchImpl = fixtureFetch()
    const result = await fetchIcsEvents({
      urls: [FEED_A, FEED_B, FEED_C, FEED_DOWN],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
    })

    expect(result.failedCount).toBe(1)
    expect(fetchImpl).toHaveBeenCalledTimes(4)
    expect(result.events.map((event) => event.externalId)).toEqual([
      'jazz-a-2030-06-14@fixture.example',
      'jazz-b-2030-06-14@fixture.example',
      'piano-b-2030-06-21@fixture.example',
      'farmers-market-2030-06-08@fixture.example',
    ])
  })

  it('skips the cancelled and the past event in feed A', async () => {
    const fetchImpl = fixtureFetch()
    const result = await fetchIcsEvents({
      urls: [FEED_A],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
    })

    expect(result.failedCount).toBe(0)
    expect(result.events.map((event) => event.title)).toEqual(['Jazz Night at the Park'])
  })

  it('maps venue and source link from the feed and leaves the locality empty', async () => {
    const fetchImpl = fixtureFetch()
    const result = await fetchIcsEvents({
      urls: [FEED_A],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: NOW,
    })

    expect(result.events[0]).toMatchObject({
      source: 'ics',
      startsAt: new Date('2030-06-14T02:30:00Z'),
      endsAt: new Date('2030-06-14T04:00:00Z'),
      venueName: 'Golden Gate Park Bandshell',
      sourceUrl: 'https://feed-a.example/jazz-night',
      city: null,
      latitude: null,
      longitude: null,
    })
  })
})
