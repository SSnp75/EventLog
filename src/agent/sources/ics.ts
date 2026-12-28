import { parseICS, type VEvent } from 'node-ical'
import type { NormalizedEvent } from '../normalize'
const REQUEST_TIMEOUT_MS = 15_000
export type FetchIcsOptions = {
  urls: string[]
  fetchImpl: typeof fetch
  now: Date
}
export type IcsFetchResult = {
  events: NormalizedEvent[]
  // Feeds that failed. Their URLs are not logged, because a subscription URL can carry a token.
  failedCount: number
}
// Node-ical returns a string, or { val, params } when a property has parameters.
function textOf(value: unknown): string {
  const raw =
    typeof value === 'object' && value !== null && 'val' in value ? (value as { val: unknown }).val : value
  return typeof raw === 'string' ? raw.trim() : ''
}
// Maps one VEVENT. Returns null for events that cannot be stored: no uid, no title, no start,
// cancelled, or already over. Recurring events keep only their base instance.
function mapVEvent(event: VEvent, now: Date): NormalizedEvent | null {
  const externalId = textOf(event.uid)
  const title = textOf(event.summary)
  if (!externalId || !title || !(event.start instanceof Date)) {
    return null
  }
  if (textOf(event.status) === 'CANCELLED') {
    return null
  }
  const endsAt = event.end instanceof Date ? event.end : null
  if ((endsAt ?? event.start).getTime() < now.getTime()) {
    return null
  }
  const location = textOf(event.location)
  const url = textOf(event.url)
  return {
    source: 'ics',
    externalId,
    title,
    category: 'community',
    startsAt: event.start,
    endsAt,
    venueName: location || null,
    address: null,
    city: null,
    region: null,
    countryCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: url || null,
    imageUrl: null,
    sourceScore: null,
  }
}
// Fetches each feed and keeps the events it can map. A failing feed is counted and skipped.
export async function fetchIcsEvents({ urls, fetchImpl, now }: FetchIcsOptions): Promise<IcsFetchResult> {
  const events: NormalizedEvent[] = []
  let failedCount = 0
  for (const url of urls) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const calendar = parseICS(await response.text())
      for (const component of Object.values(calendar)) {
        if (component && component.type === 'VEVENT') {
          const mapped = mapVEvent(component, now)
          if (mapped) {
            events.push(mapped)
          }
        }
      }
    } catch (error) {
      failedCount += 1
      const reason = error instanceof Error ? error.message : 'unknown error'
      console.error(`ICS feed skipped: ${reason}`)
    }
  }
  return { events, failedCount }
}
