import { z } from 'zod'
import { mapTicketmasterSegment, type NormalizedEvent } from '../normalize'
// Discovery API v2, confirmed against the live developer docs (v1 is the older version).
const DISCOVERY_EVENTS_URL = 'https://app.ticketmaster.com/discovery/v2/events.json'
const PAGE_SIZE = 100
const REQUEST_TIMEOUT_MS = 15_000
export type FetchTicketmasterOptions = {
  apiKey: string
  lat: number
  lng: number
  radiusKm: number
  from: Date
  to: Date
  fetchImpl: typeof fetch
}
const venueSchema = z.object({
  name: z.string().optional(),
  address: z.object({ line1: z.string().optional() }).optional(),
  city: z.object({ name: z.string().optional() }).optional(),
  state: z.object({ stateCode: z.string().optional() }).optional(),
  country: z.object({ countryCode: z.string().optional() }).optional(),
  location: z.object({ latitude: z.string(), longitude: z.string() }).optional(),
})
// Only the fields we store. Anything else in the response is ignored. Description text is not kept.
const eventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  url: z.string().optional(),
  dates: z.object({
    start: z.object({ dateTime: z.string().optional() }),
    end: z.object({ dateTime: z.string().optional() }).optional(),
  }),
  classifications: z
    .array(z.object({ segment: z.object({ name: z.string() }).optional() }))
    .optional(),
  images: z.array(z.object({ url: z.string(), width: z.number().optional() })).optional(),
  _embedded: z.object({ venues: z.array(venueSchema).optional() }).optional(),
})
const responseSchema = z.object({
  _embedded: z.object({ events: z.array(z.unknown()) }).optional(),
})
// Ticketmaster takes ISO times without milliseconds, such as 2030-01-31T19:00:00Z.
function toTicketmasterTime(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}
function parseDate(value: string | undefined): Date | null {
  if (!value) {
    return null
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}
function parseCoordinate(value: string | undefined): number | null {
  if (value === undefined) {
    return null
  }
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}
function mapEvent(raw: z.infer<typeof eventSchema>, sourceScore: number): NormalizedEvent | null {
  const startsAt = parseDate(raw.dates.start.dateTime)
  if (!startsAt) {
    // Events with only a local date and no time are skipped: the time zone is not known here.
    return null
  }
  const venue = raw._embedded?.venues?.[0]
  const largestImage = [...(raw.images ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]
  return {
    source: 'ticketmaster',
    externalId: raw.id,
    title: raw.name.trim(),
    category: mapTicketmasterSegment(raw.classifications?.[0]?.segment?.name),
    startsAt,
    endsAt: parseDate(raw.dates.end?.dateTime),
    venueName: venue?.name ?? null,
    address: venue?.address?.line1 ?? null,
    city: venue?.city?.name ?? null,
    region: venue?.state?.stateCode ?? null,
    countryCode: venue?.country?.countryCode ?? null,
    latitude: parseCoordinate(venue?.location?.latitude),
    longitude: parseCoordinate(venue?.location?.longitude),
    sourceUrl: raw.url ?? null,
    imageUrl: largestImage?.url ?? null,
    sourceScore,
  }
}
// Throws on a non-2xx response. The error names only the status, never the URL, which carries the API key.
export async function fetchTicketmasterEvents(options: FetchTicketmasterOptions): Promise<NormalizedEvent[]> {
  const { apiKey, lat, lng, radiusKm, from, to, fetchImpl } = options
  const query = new URLSearchParams({
    apikey: apiKey,
    latlong: `${lat},${lng}`,
    radius: String(radiusKm),
    unit: 'km',
    startDateTime: toTicketmasterTime(from),
    endDateTime: toTicketmasterTime(to),
    size: String(PAGE_SIZE),
    sort: 'relevance,desc',
  })
  const response = await fetchImpl(`${DISCOVERY_EVENTS_URL}?${query.toString()}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`Ticketmaster request failed with HTTP ${response.status}`)
  }
  const body = responseSchema.parse(await response.json())
  const items = body._embedded?.events ?? []
  const events: NormalizedEvent[] = []
  for (const [index, item] of items.entries()) {
    // The first event scores 1 and the last scores 1 / n. Skipped events still count toward n.
    const sourceScore = (items.length - index) / items.length
    const parsed = eventSchema.safeParse(item)
    if (!parsed.success) {
      continue
    }
    const mapped = mapEvent(parsed.data, sourceScore)
    if (mapped) {
      events.push(mapped)
    }
  }
  return events
}
