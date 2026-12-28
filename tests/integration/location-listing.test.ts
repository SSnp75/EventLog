import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { registerUser } from '@/lib/auth/accounts'
import { findPublishedEventBySlug, postgresEventsStore } from '@/lib/events/store'
import { loadUserSignals } from '@/lib/feed'
import { loadPlaceCandidates } from '@/lib/location/candidates'
import { rankForPlace } from '@/lib/location/scope'
import { loadPlaceListing, type PlaceListingCard } from '@/lib/listing'
import { setReaction } from '@/lib/reactions/service'
import { postgresReactionsStore } from '@/lib/reactions/store'
import { listPlaces } from '@/lib/places/store'
import type { Place } from '@/lib/places/place'
import type { UserSignals } from '@/lib/ranking/ranking'

const sql = getSql()
const runId = Date.now()
const slugPrefix = `location-test-${runId}-`
const emailPrefix = `location-test-${runId}-`
const password = 'a long enough password'
const anonymous: UserSignals = { interests: [], reactions: [] }

afterAll(async () => {
  await sql`DELETE FROM events WHERE slug LIKE ${`${slugPrefix}%`}`
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})

type EventSeed = {
  label: string
  category?: string
  daysAhead?: number
  latitude: number | null
  longitude: number | null
  countryCode?: string
  city?: string
  goingCount?: number
  externalId?: string
}

// Inserts an agent-style event (external_id 'test:<runId>:<label>') and returns its id and slug.
async function insertEvent(seed: EventSeed): Promise<{ id: string; slug: string }> {
  const slug = `${slugPrefix}${seed.label}`
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO events (
      slug, title, category, starts_at, city, latitude, longitude, country_code,
      source, external_id, status, going_count
    )
    VALUES (
      ${slug}, ${`Location ${seed.label}`}, ${seed.category ?? 'music'},
      now() + make_interval(days => ${seed.daysAhead ?? 3}),
      ${seed.city ?? 'San Francisco, CA'}, ${seed.latitude}, ${seed.longitude},
      ${seed.countryCode ?? 'US'}, 'agent', ${seed.externalId ?? `test:${runId}:${seed.label}`}, 'published',
      ${seed.goingCount ?? 0}
    )
    RETURNING id
  `
  return { id: row.id, slug }
}

async function findPlace(slug: string): Promise<Place> {
  const place = (await listPlaces()).find((candidate) => candidate.slug === slug)
  if (!place) {
    throw new Error(`seed place ${slug} is missing`)
  }
  return place
}

// Reads every page, so events from other data in the database cannot push ours off page 1.
async function listAll(place: Place, signals: UserSignals): Promise<PlaceListingCard[]> {
  const all: PlaceListingCard[] = []
  for (let page = 1; page <= 100; page += 1) {
    const result = await loadPlaceListing(place, { q: '', page }, new Date(), signals)
    all.push(...result.events)
    if (!result.hasNextPage) {
      break
    }
  }
  return all.filter((event) => event.slug.startsWith(slugPrefix))
}

describe('place listing', () => {
  it('orders local, then regional, then national, and filters by country and city', async () => {
    const place = await findPlace('san-francisco-ca')

    // About 1 km from downtown SF: local.
    await insertEvent({ label: 'local', latitude: 37.779, longitude: -122.4194, goingCount: 0 })
    // Sacramento, about 120 km away: regional. More popular than the local event, but scope still wins.
    await insertEvent({ label: 'regional', latitude: 38.5816, longitude: -121.4944, goingCount: 20 })
    // 300 km north of SF: national, with the most reactions of all.
    await insertEvent({ label: 'national', latitude: 40.4749, longitude: -122.4194, goingCount: 50 })
    // New York, same country, far away: national.
    await insertEvent({ label: 'national-ny', latitude: 40.7128, longitude: -74.006, goingCount: 5 })
    // London: another country, never shown.
    await insertEvent({ label: 'london', latitude: 51.5074, longitude: -0.1278, countryCode: 'GB', goingCount: 99 })
    // No coordinates, city matches the place name: local.
    await insertEvent({ label: 'ungeocoded-match', latitude: null, longitude: null, city: 'San Francisco, CA' })
    // No coordinates, different city: never shown.
    await insertEvent({ label: 'ungeocoded-other', latitude: null, longitude: null, city: 'Oakland, CA' })

    const events = await listAll(place, anonymous)
    const byLabel = new Map(events.map((event) => [event.slug.replace(slugPrefix, ''), event]))

    expect([...byLabel.keys()].sort()).toEqual(
      ['local', 'national', 'national-ny', 'regional', 'ungeocoded-match'].sort(),
    )
    expect(byLabel.get('local')?.scope).toBe('local')
    expect(byLabel.get('ungeocoded-match')?.scope).toBe('local')
    expect(byLabel.get('regional')?.scope).toBe('regional')
    expect(byLabel.get('national')?.scope).toBe('national')

    const scopes = events.map((event) => event.scope)
    const rank = { local: 0, regional: 1, national: 2 }
    expect(scopes).toEqual([...scopes].sort((a, b) => rank[a] - rank[b]))
    // Within the national scope, the more popular event comes first.
    const national = events.filter((event) => event.scope === 'national').map((event) => event.slug)
    expect(national).toEqual([`${slugPrefix}national`, `${slugPrefix}national-ny`])
  })

  it('orders by interest inside a scope for a signed-in user, and drops not_for_me', async () => {
    const place = await findPlace('san-francisco-ca')
    const user = await registerUser({
      email: `${emailPrefix}interests@example.com`,
      password,
      displayName: 'Interests',
    })
    await sql`INSERT INTO user_interests (user_id, category) VALUES (${user.id}, 'arts')`

    // One going reaction: popularity 2, log1p is about 1.1, below the interest boost of 3.
    const popularMusic = await insertEvent({
      label: 'interest-music',
      category: 'music',
      latitude: 37.78,
      longitude: -122.42,
      goingCount: 1,
    })
    const arts = await insertEvent({
      label: 'interest-arts',
      category: 'arts',
      latitude: 37.781,
      longitude: -122.421,
    })
    const dislike = await insertEvent({
      label: 'interest-disliked',
      // Another category, so its not_for_me does not lower the arts affinity under test.
      category: 'comedy',
      latitude: 37.782,
      longitude: -122.422,
      goingCount: 80,
    })
    await setReaction(user, dislike.id, 'not_for_me', postgresReactionsStore)

    const signals = await loadUserSignals(user.id)
    // Only this test's events: the first test's events share the run prefix and stay in the table.
    const events = (await listAll(place, signals)).filter((event) =>
      event.slug.startsWith(`${slugPrefix}interest-`),
    )
    const slugs = events.map((event) => event.slug)

    expect(slugs).not.toContain(dislike.slug)
    expect(slugs).toEqual([arts.slug, popularMusic.slug])
    expect(events.every((event) => event.scope === 'local')).toBe(true)
  })
  it('puts the stored summary on the listing card, and null when there is none', async () => {
    const place = await findPlace('san-francisco-ca')
    const summarised = await insertEvent({ label: 'summary-yes', latitude: 37.7, longitude: -122.4 })
    await insertEvent({ label: 'summary-no', latitude: 37.7, longitude: -122.4 })
    await sql`UPDATE events SET summary = ${'A relaxed evening of jazz by the bandshell.'} WHERE id = ${summarised.id}`
    const events = await listAll(place, anonymous)
    const bySlug = new Map(events.map((event) => [event.slug, event]))
    expect(bySlug.get(summarised.slug)?.summary).toBe('A relaxed evening of jazz by the bandshell.')
    expect(bySlug.get(`${slugPrefix}summary-no`)?.summary).toBeNull()
  })
  it('shows the King County legend on the card and the event page for a stored King County row only', async () => {
    const place = await findPlace('san-francisco-ca')
    const countyEvent = await insertEvent({
      label: 'king-county',
      latitude: 37.7,
      longitude: -122.4,
      externalId: `socrata:ixih-h5vd:legend-${runId}`,
    })
    const otherEvent = await insertEvent({ label: 'not-king-county', latitude: 37.7, longitude: -122.4 })
    const events = await listAll(place, anonymous)
    const bySlug = new Map(events.map((event) => [event.slug, event]))
    expect(bySlug.get(countyEvent.slug)?.kingCountyLegend).toBe(true)
    expect(bySlug.get(otherEvent.slug)?.kingCountyLegend).toBe(false)
    expect((await findPublishedEventBySlug(countyEvent.slug))?.kingCountyLegend).toBe(true)
    expect((await findPublishedEventBySlug(otherEvent.slug))?.kingCountyLegend).toBe(false)
  })
  it('shows a user-created event in its city when it has no coordinates', async () => {
    const place = await findPlace('san-francisco-ca')
    const author = await registerUser({
      email: `${emailPrefix}author@example.com`,
      password,
      displayName: 'Author',
    })
    const slug = `${slugPrefix}user-created`
    // The store fills country_code from config, so the row matches the place's country.
    await postgresEventsStore.insertEvent({
      slug,
      title: 'Location user-created',
      description: null,
      category: 'music',
      startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      endsAt: null,
      venueName: null,
      address: null,
      city: 'San Francisco, CA',
      sourceUrl: null,
      imageUrl: null,
      source: 'user',
      authorId: author.id,
      status: 'published',
    })
    const listed = await listAll(place, anonymous)
    expect(listed.map((event) => event.slug)).toContain(slug)
    // Same path as /for-you: candidates loaded for the place, then ranked.
    const candidates = await loadPlaceCandidates(place, new Date(), '')
    const feed = rankForPlace(candidates, place, anonymous, new Date())
    expect(feed.map((event) => event.slug)).toContain(slug)
  })
})
