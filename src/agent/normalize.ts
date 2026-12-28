import type { Category } from '@/lib/categories'
import { haversineKm, type LatLng } from '@/lib/geo/distance'

export { haversineKm, type LatLng } from '@/lib/geo/distance'

// One event as every source delivers it. `source` names the provider (ticketmaster, ics, or socrata).
export type NormalizedEvent = {
  source: 'ticketmaster' | 'ics' | 'socrata'
  externalId: string
  title: string
  category: Category
  startsAt: Date
  endsAt: Date | null
  venueName: string | null
  address: string | null
  city: string | null
  region: string | null
  countryCode: string | null
  latitude: number | null
  longitude: number | null
  sourceUrl: string | null
  imageUrl: string | null
  // Position-based score in (0, 1]. Null for sources that do not rank their events.
  sourceScore: number | null
}
const TICKETMASTER_SEGMENTS = new Map<string, Category>([
  ['Music', 'music'],
  ['Sports', 'sports'],
  ['Arts & Theatre', 'arts'],
  ['Film', 'arts'],
  ['Miscellaneous', 'community'],
  ['Family', 'family'],
])
// Ticketmaster segment name to our category. Unknown names become community.
export function mapTicketmasterSegment(name: string | undefined): Category {
  return TICKETMASTER_SEGMENTS.get(name ?? '') ?? 'community'
}
// An event with no coordinates is outside the radius.
export function withinRadius(
  event: { latitude: number | null; longitude: number | null },
  locality: LatLng,
  radiusKm: number,
): boolean {
  if (event.latitude === null || event.longitude === null) {
    return false
  }
  return haversineKm(locality, { lat: event.latitude, lng: event.longitude }) <= radiusKm
}
const MS_PER_DAY = 24 * 60 * 60 * 1000
// True when the event starts from now up to `days` days ahead.
export function withinLookahead(startsAt: Date, now: Date, days: number): boolean {
  const start = startsAt.getTime()
  return start >= now.getTime() && start <= now.getTime() + days * MS_PER_DAY
}
