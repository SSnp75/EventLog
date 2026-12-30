import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { NormalizedEvent } from '../normalize'

// Socrata open-data portals. Each dataset is read through its SODA JSON endpoint, which needs no login.
// Column names come from the live endpoints (checked with ?$limit=2). Each dataset page is the source link.

const REQUEST_TIMEOUT_MS = 15_000
const ROW_LIMIT = 1000

// Start and end times in these datasets are Pacific local time with no time zone.
const LOCAL_TIME_ZONE = 'America/Los_Angeles'

export type SocrataDataset = {
  // Dataset id, also the prefix of every stored external id.
  key: string
  label: string
  host: string
  pageUrl: string
  // Name of the config field that holds this portal's app token.
  tokenSetting: 'SOCRATA_KING_COUNTY_APP_TOKEN' | 'SOCRATA_SEATTLE_APP_TOKEN'
  // Config flag that must be true for this dataset to run. Null means the dataset runs whenever
  // SOCRATA_SOURCES_ENABLED is true.
  optInSetting: 'SOCRATA_SEATTLE_SOURCE_ENABLED' | null
  // Column used for the start filter in $where.
  startColumn: string
  // Maps one raw row. Returns null for a row that cannot be stored.
  toEvent: (raw: unknown) => NormalizedEvent | null
}

export type FetchSocrataOptions = {
  dataset: SocrataDataset
  appToken: string
  fetchImpl: typeof fetch
  from: Date
  to: Date
}

const zoneFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: LOCAL_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

// Offset of LOCAL_TIME_ZONE from UTC at one instant, in milliseconds (negative west of Greenwich).
function zoneOffsetMs(instant: Date): number {
  const parts: Record<string, number> = {}
  for (const part of zoneFormatter.formatToParts(instant)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value)
    }
  }
  const wallClock = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return wallClock - Math.floor(instant.getTime() / 1000) * 1000
}

// Reads "2030-06-14T10:00:00.000" as Pacific local time. Returns null when the text has no date and time.
export function parsePacificTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value)
  if (!match) {
    return null
  }
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map((part) => Number(part ?? 0))
  const wallClock = Date.UTC(year, month - 1, day, hour, minute, second)
  // Two passes: the first guess can sit on the other side of a daylight saving change.
  const firstGuess = wallClock - zoneOffsetMs(new Date(wallClock))
  return new Date(wallClock - zoneOffsetMs(new Date(firstGuess)))
}

// Socrata returns an absent field, not an empty one, for a blank cell in some datasets. Both mean no value.
function textOrNull(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

// Socrata floating timestamps are compared as text, so the filter uses UTC wall-clock text.
function toSoqlTime(date: Date): string {
  return date.toISOString().slice(0, 19)
}

const kingCountyRow = z.object({
  start_time: z.string(),
  end_time: z.string().optional(),
  event_name: z.string(),
  location_name: z.string().optional(),
  location: z.object({ coordinates: z.tuple([z.number(), z.number()]) }).optional(),
  url: z.string().optional(),
})

// Both King County datasets share these columns. The row id is a hash of the start, the name, and the place.
function kingCountyEvent(dataset: SocrataDataset, raw: unknown): NormalizedEvent | null {
  const parsed = kingCountyRow.safeParse(raw)
  const title = parsed.success ? textOrNull(parsed.data.event_name) : null
  const startsAt = parsed.success ? parsePacificTime(parsed.data.start_time) : null
  if (!parsed.success || !title || !startsAt) {
    return null
  }
  const row = parsed.data
  const endsAt = row.end_time ? parsePacificTime(row.end_time) : null
  const [longitude, latitude] = row.location?.coordinates ?? [null, null]
  const venueName = textOrNull(row.location_name)
  const hash = createHash('sha256')
    .update(`${row.start_time}|${title}|${venueName ?? ''}`)
    .digest('hex')
    .slice(0, 16)
  return {
    source: 'socrata',
    externalId: `${dataset.key}:${hash}`,
    title,
    category: 'community',
    startsAt,
    endsAt,
    venueName,
    address: null,
    city: null,
    region: null,
    countryCode: null,
    latitude,
    longitude,
    sourceUrl: textOrNull(row.url) ?? dataset.pageUrl,
    imageUrl: null,
    sourceScore: null,
  }
}

const permitRow = z.object({
  year_month_app: z.string(),
  name_of_event: z.string(),
  event_start_date: z.string(),
  event_end_date: z.string().optional(),
  event_location_neighborhood: z.string().optional(),
})

// Permit rows are applications, not confirmed events. The title says so, and the id is the permit number.
function permitEvent(dataset: SocrataDataset, raw: unknown): NormalizedEvent | null {
  const parsed = permitRow.safeParse(raw)
  const name = parsed.success ? textOrNull(parsed.data.name_of_event) : null
  const startsAt = parsed.success ? parsePacificTime(parsed.data.event_start_date) : null
  if (!parsed.success || !name || !startsAt) {
    return null
  }
  const row = parsed.data
  return {
    source: 'socrata',
    externalId: `${dataset.key}:${row.year_month_app}`,
    title: `${name} (permit application)`,
    category: 'community',
    startsAt,
    endsAt: row.event_end_date ? parsePacificTime(row.event_end_date) : null,
    venueName: textOrNull(row.event_location_neighborhood),
    address: null,
    city: null,
    region: null,
    countryCode: null,
    latitude: null,
    longitude: null,
    sourceUrl: dataset.pageUrl,
    imageUrl: null,
    sourceScore: null,
  }
}

// The three datasets. Each is listed as public domain on its dataset page. The Seattle dataset runs only when
// SOCRATA_SEATTLE_SOURCE_ENABLED is true.
// Exact titles of test rows that the King County public events dataset publishes. These rows are dropped
// before storage. Keep the list short and exact, so no real event is matched. See docs/open-items.md.
const KING_COUNTY_TEST_TITLES: ReadonlySet<string> = new Set(['Hello World'])

const KING_COUNTY_PUBLIC_EVENTS: SocrataDataset = {
  key: 'ixih-h5vd',
  label: 'King County public events',
  host: 'data.kingcounty.gov',
  pageUrl: 'https://data.kingcounty.gov/County-Operations/public-events/ixih-h5vd',
  tokenSetting: 'SOCRATA_KING_COUNTY_APP_TOKEN',
  optInSetting: null,
  startColumn: 'start_time',
  toEvent: (raw) => {
    const event = kingCountyEvent(KING_COUNTY_PUBLIC_EVENTS, raw)
    return event && !KING_COUNTY_TEST_TITLES.has(event.title) ? event : null
  },
}

const KING_COUNTY_DCHS_CALENDAR: SocrataDataset = {
  key: 'ihej-kxp4',
  label: 'King County DCHS main calendar',
  host: 'data.kingcounty.gov',
  pageUrl: 'https://data.kingcounty.gov/County-Operations/DCHS-main-calendar/ihej-kxp4',
  tokenSetting: 'SOCRATA_KING_COUNTY_APP_TOKEN',
  optInSetting: null,
  startColumn: 'start_time',
  toEvent: (raw) => kingCountyEvent(KING_COUNTY_DCHS_CALENDAR, raw),
}

const SEATTLE_SPECIAL_EVENT_PERMITS: SocrataDataset = {
  key: 'dm95-f8w5',
  label: 'Seattle special events permits',
  host: 'data.seattle.gov',
  pageUrl: 'https://data.seattle.gov/Community-and-Culture/Special-Events-Permits/dm95-f8w5',
  tokenSetting: 'SOCRATA_SEATTLE_APP_TOKEN',
  // Off by default. Its portal terms are not yet read (see README).
  optInSetting: 'SOCRATA_SEATTLE_SOURCE_ENABLED',
  startColumn: 'event_start_date',
  toEvent: (raw) => permitEvent(SEATTLE_SPECIAL_EVENT_PERMITS, raw),
}

export const SOCRATA_DATASETS: SocrataDataset[] = [
  KING_COUNTY_PUBLIC_EVENTS,
  KING_COUNTY_DCHS_CALENDAR,
  SEATTLE_SPECIAL_EVENT_PERMITS,
]
// Fetches the rows that start between `from` and `to`, and maps each one. Rows that cannot be mapped are skipped.
// Throws when the request fails or the body is not a JSON array. The caller records the failure.
export async function fetchSocrataEvents({
  dataset,
  appToken,
  fetchImpl,
  from,
  to,
}: FetchSocrataOptions): Promise<NormalizedEvent[]> {
  const url = new URL(`https://${dataset.host}/resource/${dataset.key}.json`)
  url.searchParams.set(
    '$where',
    `${dataset.startColumn} >= '${toSoqlTime(from)}' AND ${dataset.startColumn} <= '${toSoqlTime(to)}'`,
  )
  url.searchParams.set('$order', dataset.startColumn)
  url.searchParams.set('$limit', String(ROW_LIMIT))
  const headers: Record<string, string> = { accept: 'application/json' }
  if (appToken) {
    headers['X-App-Token'] = appToken
  }
  const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  const body: unknown = await response.json()
  if (!Array.isArray(body)) {
    throw new Error('response is not a JSON array')
  }
  const events: NormalizedEvent[] = []
  for (const raw of body) {
    const event = dataset.toEvent(raw)
    if (event) {
      events.push(event)
    }
  }
  return events
}
