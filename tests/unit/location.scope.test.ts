import { describe, expect, it } from 'vitest'
import { haversineKm } from '@/lib/geo/distance'
import {
  classifyScope,
  rankForPlace,
  type PlaceLike,
  type ScopedLocation,
} from '@/lib/location/scope'
import type { RankableEvent, UserSignals } from '@/lib/ranking/ranking'

const now = new Date('2030-01-01T00:00:00Z')
const day = 24 * 60 * 60 * 1000
const EARTH_RADIUS_KM = 6371

const sf: PlaceLike = { name: 'San Francisco', countryCode: 'US', latitude: 37.7749, longitude: -122.4194 }
const center = { lat: sf.latitude, lng: sf.longitude }

function distanceFromPlace(point: { latitude: number; longitude: number }): number {
  return haversineKm(center, { lat: point.latitude, lng: point.longitude })
}

// A point due north of the place, `km` kilometres along the meridian.
function northOf(place: PlaceLike, km: number): { latitude: number; longitude: number } {
  const degrees = km / ((EARTH_RADIUS_KM * Math.PI) / 180)
  return { latitude: place.latitude + degrees, longitude: place.longitude }
}

function located(overrides: Partial<ScopedLocation> = {}): ScopedLocation {
  return { latitude: sf.latitude, longitude: sf.longitude, city: 'San Francisco', countryCode: 'US', ...overrides }
}

type TestEvent = RankableEvent & ScopedLocation

function event(id: string, overrides: Partial<TestEvent> = {}): TestEvent {
  return {
    id,
    category: 'community',
    startsAt: new Date(now.getTime() + 2 * day),
    goingCount: 0,
    interestedCount: 0,
    ...located(),
    ...overrides,
  }
}

const noSignals: UserSignals = { interests: [], reactions: [] }

describe('classifyScope', () => {
  it('sorts distances just under and just over 25 km into local and regional', () => {
    const under = northOf(sf, 24.99)
    const over = northOf(sf, 25.01)
    expect(distanceFromPlace(under)).toBeCloseTo(24.99, 3)
    expect(distanceFromPlace(over)).toBeCloseTo(25.01, 3)
    expect(classifyScope(located(under), sf)).toBe('local')
    expect(classifyScope(located(over), sf)).toBe('regional')
  })

  it('sorts distances just under and just over 250 km into regional and national', () => {
    const under = northOf(sf, 249.99)
    const over = northOf(sf, 250.01)
    expect(distanceFromPlace(under)).toBeCloseTo(249.99, 3)
    expect(distanceFromPlace(over)).toBeCloseTo(250.01, 3)
    expect(classifyScope(located(under), sf)).toBe('regional')
    expect(classifyScope(located(over), sf)).toBe('national')
  })

  it('returns null for an event in another country', () => {
    expect(classifyScope(located({ countryCode: 'CA' }), sf)).toBeNull()
    expect(classifyScope(located({ countryCode: null }), sf)).toBeNull()
  })

  it('matches an ungeocoded event to local when its city equals the place name ignoring case', () => {
    const ungeocoded = { latitude: null, longitude: null, city: '  san francisco ', countryCode: 'US' }
    expect(classifyScope(ungeocoded, sf)).toBe('local')
  })

  it('returns null for an ungeocoded event in another city', () => {
    const ungeocoded = { latitude: null, longitude: null, city: 'Oakland', countryCode: 'US' }
    expect(classifyScope(ungeocoded, sf)).toBeNull()
  })
})

describe('rankForPlace', () => {
  it('places every local event before every regional and national event', () => {
    const local = event('local', { goingCount: 0 })
    const regional = event('regional', { ...located(northOf(sf, 100)), goingCount: 0 })
    const national = event('national', { ...located(northOf(sf, 900)), goingCount: 999 })
    const ids = rankForPlace([national, regional, local], sf, noSignals, now).map((e) => e.id)
    expect(ids).toEqual(['local', 'regional', 'national'])
  })

  it('places every regional event before every national event regardless of popularity', () => {
    const regional = event('regional', { ...located(northOf(sf, 100)), goingCount: 0 })
    const national = event('national', { ...located(northOf(sf, 900)), goingCount: 999 })
    expect(rankForPlace([national, regional], sf, noSignals, now).map((e) => e.id)).toEqual([
      'regional',
      'national',
    ])
  })

  it('moves an interest match up only within its own scope', () => {
    const interests: UserSignals = { interests: ['music'], reactions: [] }
    const localCommunity = event('local', { category: 'community' })
    const regionalPopular = event('regional-popular', { ...located(northOf(sf, 100)), goingCount: 2 })
    const regionalMusic = event('regional-music', { ...located(northOf(sf, 120)), category: 'music' })
    const nationalMusic = event('national-music', { ...located(northOf(sf, 900)), category: 'music' })
    const ids = rankForPlace(
      [nationalMusic, regionalPopular, regionalMusic, localCommunity],
      sf,
      interests,
      now,
    ).map((e) => e.id)
    expect(ids).toEqual(['local', 'regional-music', 'regional-popular', 'national-music'])
  })

  it('removes events the user marked not_for_me', () => {
    const hidden = event('hidden', { goingCount: 9 })
    const shown = event('shown')
    const signals: UserSignals = {
      interests: [],
      reactions: [{ eventId: 'hidden', category: 'community', reaction: 'not_for_me' }],
    }
    expect(rankForPlace([hidden, shown], sf, signals, now).map((e) => e.id)).toEqual(['shown'])
  })

  it('excludes events that started before now', () => {
    const past = event('past', { goingCount: 9, startsAt: new Date(now.getTime() - 1) })
    expect(rankForPlace([past], sf, noSignals, now)).toEqual([])
  })

  it('attaches the scope to each result and leaves events out of other countries', () => {
    const local = event('local')
    const foreign = event('foreign', { countryCode: 'CA' })
    const result = rankForPlace([foreign, local], sf, noSignals, now)
    expect(result.map((e) => [e.id, e.scope])).toEqual([['local', 'local']])
  })

  it('does not reorder the input array', () => {
    const input = [event('x', { goingCount: 1 }), event('y', { goingCount: 2 })]
    rankForPlace(input, sf, noSignals, now)
    expect(input.map((e) => e.id)).toEqual(['x', 'y'])
  })
})
