// Scope of an event relative to a place, and the ranking of events for that place. Pure functions: no I/O, no Next or database imports.
import { haversineKm } from '@/lib/geo/distance'
import {
  categoryAffinity,
  personalScore,
  type RankableEvent,
  type UserSignals,
} from '@/lib/ranking/ranking'

export const LOCAL_RADIUS_KM = 25
export const REGIONAL_RADIUS_KM = 250

export type Scope = 'local' | 'regional' | 'national'

export const SCOPE_RANK: Record<Scope, number> = { local: 0, regional: 1, national: 2 }

export type PlaceLike = {
  name: string
  countryCode: string
  latitude: number
  longitude: number
}

export type ScopedLocation = {
  latitude: number | null
  longitude: number | null
  city: string
  countryCode: string | null
}

// Local within 25 km, regional within 250 km (both inclusive), national otherwise, always in the place's country.
// Events without coordinates are local only when their city equals the place name.
export function classifyScope(event: ScopedLocation, place: PlaceLike): Scope | null {
  if (event.countryCode !== place.countryCode) {
    return null
  }
  if (event.latitude !== null && event.longitude !== null) {
    const distance = haversineKm(
      { lat: place.latitude, lng: place.longitude },
      { lat: event.latitude, lng: event.longitude },
    )
    if (distance <= LOCAL_RADIUS_KM) {
      return 'local'
    }
    return distance <= REGIONAL_RADIUS_KM ? 'regional' : 'national'
  }
  return event.city.trim().toLowerCase() === place.name.trim().toLowerCase() ? 'local' : null
}

// Upcoming events in scope for the place, minus those the user marked not_for_me.
// Order: scope (local, regional, national), then personal score, then earlier start, then smaller id.
export function rankForPlace<T extends RankableEvent & ScopedLocation>(
  events: readonly T[],
  place: PlaceLike,
  signals: UserSignals,
  now: Date,
): Array<T & { scope: Scope }> {
  const notForMe = new Set(
    signals.reactions.filter((signal) => signal.reaction === 'not_for_me').map((signal) => signal.eventId),
  )
  const interests = new Set(signals.interests)
  const affinity = categoryAffinity(signals)
  return events
    .filter((event) => event.startsAt.getTime() >= now.getTime() && !notForMe.has(event.id))
    .flatMap((event) => {
      const scope = classifyScope(event, place)
      return scope === null
        ? []
        : [{ event, scope, score: personalScore(event, interests, affinity) }]
    })
    .sort(
      (a, b) =>
        SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] ||
        b.score - a.score ||
        a.event.startsAt.getTime() - b.event.startsAt.getTime() ||
        compareText(a.event.id, b.event.id),
    )
    .map(({ event, scope }) => ({ ...event, scope }))
}

function compareText(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
