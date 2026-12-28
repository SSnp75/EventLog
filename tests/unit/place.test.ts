import { describe, expect, it } from 'vitest'
import { nearestPlace, resolveDefaultPlace, type Place } from '@/lib/places/place'

function place(slug: string, name: string, latitude: number, longitude: number): Place {
  return {
    id: `id-${slug}`,
    slug,
    name,
    region: 'XX',
    countryCode: 'US',
    latitude,
    longitude,
    timeZone: 'America/Los_Angeles',
  }
}

const sanFrancisco = place('san-francisco-ca', 'San Francisco, CA', 37.7749, -122.4194)
const seattle = place('seattle-wa', 'Seattle, WA', 47.6062, -122.3321)
const austin = place('austin-tx', 'Austin, TX', 30.2672, -97.7431)
const places = [seattle, sanFrancisco, austin]

describe('nearestPlace', () => {
  it('returns the closest place to a point', () => {
    expect(nearestPlace(places, { lat: 37.8, lng: -122.27 })?.slug).toBe('san-francisco-ca')
  })

  it('returns null for an empty list', () => {
    expect(nearestPlace([], { lat: 37.7749, lng: -122.4194 })).toBeNull()
  })

  it('breaks an exact tie by the smallest slug', () => {
    const first = place('alpha', 'Alpha', 10, 10)
    const second = place('beta', 'Beta', 10, 10)
    expect(nearestPlace([second, first], { lat: 10, lng: 10 })?.slug).toBe('alpha')
  })
})

describe('resolveDefaultPlace', () => {
  it('returns the place with an exact slug match', () => {
    expect(resolveDefaultPlace(places, 'austin-tx')).toBe(austin)
  })

  it('falls back to the first place by name for an unknown slug', () => {
    expect(resolveDefaultPlace(places, 'nowhere')).toBe(austin)
  })

  it('returns null for an empty list', () => {
    expect(resolveDefaultPlace([], 'san-francisco-ca')).toBeNull()
  })
})
