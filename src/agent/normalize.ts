import type { Category } from '@/lib/categories'
// One event as every source delivers it. `source` names the provider (ticketmaster or ics).
export type NormalizedEvent = {
  source: 'ticketmaster' | 'ics'
  externalId: string
  title: string
  category: Category
  startsAt: Date
  endsAt: Date | null
  venueName: string | null
  address: string | null
  latitude: number | null
  longitude: number | null
  sourceUrl: string | null
  imageUrl: string | null
}
export type LatLng = { lat: number; lng: number }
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
const EARTH_RADIUS_KM = 6371
// Great-circle distance in kilometres between two points.
export function haversineKm(a: LatLng, b: LatLng): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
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
