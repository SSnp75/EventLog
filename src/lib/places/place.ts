import { haversineKm } from '@/lib/geo/distance'

export type Place = {
  id: string
  slug: string
  name: string
  region: string
  countryCode: string
  latitude: number
  longitude: number
  timeZone: string
}

// Returns the place closest to the point. Ties go to the smallest slug, so the result is stable.
export function nearestPlace(places: readonly Place[], point: { lat: number; lng: number }): Place | null {
  let best: Place | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const place of places) {
    const distance = haversineKm(point, { lat: place.latitude, lng: place.longitude })
    if (
      distance < bestDistance ||
      (distance === bestDistance && best !== null && place.slug < best.slug)
    ) {
      best = place
      bestDistance = distance
    }
  }
  return best
}

// Returns the place with the given slug. Unknown slugs fall back to the first place by name.
export function resolveDefaultPlace(places: readonly Place[], slug: string): Place | null {
  const exact = places.find((place) => place.slug === slug)
  if (exact) {
    return exact
  }
  const byName = [...places].sort((a, b) => a.name.localeCompare(b.name))
  return byName[0] ?? null
}
