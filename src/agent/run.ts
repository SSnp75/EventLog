import { createHash } from 'node:crypto'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import type { Config } from '@/lib/config'
import { makeSlug } from '@/lib/events/slug'
import { REGIONAL_RADIUS_KM } from '@/lib/location/scope'
import { DUPLICATE_WINDOW_MS, planIngest, type DedupeCandidate } from './dedupe'
import { withinLookahead, withinRadius, type NormalizedEvent } from './normalize'
import { fetchIcsEvents } from './sources/ics'
import { fetchSocrataEvents, SOCRATA_DATASETS } from './sources/socrata'
import { fetchTicketmasterEvents } from './sources/ticketmaster'
import { postgresAgentStore, type AgentEventRow, type AgentStore } from './store'
import { summaryHash, type SummaryClient } from './summarize'

const MS_PER_DAY = 24 * 60 * 60 * 1000
// Locality of the Socrata datasets. All of them cover King County, Washington.
const SOCRATA_CITY = 'King County, WA'
const SOCRATA_REGION = 'WA'
const SOCRATA_COUNTRY_CODE = 'US'

// Both Socrata portals set "Crawl-delay: 1" in robots.txt. Each Socrata request after the first waits this long.
const SOCRATA_CRAWL_DELAY_MS = 1000

export type AgentRunStatus = 'ok' | 'partial' | 'no_sources'

export type AgentRunResult = {
  status: AgentRunStatus
  eventsUpserted: number
  summariesWritten: number
  error: string | null
}

export type RunAgentCycleOptions = {
  config: Config
  fetchImpl: typeof fetch
  now: Date
  // Null when no Anthropic key is set. Summaries are then skipped.
  llm: SummaryClient | null
  // Defaults to the Postgres store. Tests pass an in-memory store.
  store?: AgentStore
  // Pause between Socrata requests. Defaults to SOCRATA_CRAWL_DELAY_MS. Tests pass 0 except the crawl-delay test.
  socrataCrawlDelayMs?: number
}

// Where an event is. Ticketmaster events fall back to the place their search ran for.
// iCal events fall back to the configured locality.
type Locality = { city: string; region: string | null; countryCode: string | null }

// One event ready for duplicate checks. `event` is the source record that gets stored.
type Candidate = DedupeCandidate & Locality & { event: NormalizedEvent }

// Removes API keys from error text before it is logged or stored.
function describeError(error: unknown, secrets: string[]): string {
  let message = error instanceof Error ? error.message : 'unknown error'
  for (const secret of secrets) {
    if (secret) {
      message = message.split(secret).join('[redacted]')
    }
  }
  return message
}

function toCandidate(event: NormalizedEvent, fallback: Locality): Candidate {
  return {
    provider: event.source,
    externalId: event.externalId,
    title: event.title,
    startsAt: event.startsAt,
    venueName: event.venueName,
    latitude: event.latitude,
    longitude: event.longitude,
    city: event.city ?? fallback.city,
    region: event.region ?? fallback.region,
    countryCode: event.countryCode ?? fallback.countryCode,
    event,
  }
}

// The suffix is derived from the external id, so a re-run gives the same slug for the same event.
function toRow(candidate: Candidate, alsoListedBy: string[]): AgentEventRow {
  const { event } = candidate
  const externalId = `${event.source}:${event.externalId}`
  const suffix = createHash('sha256').update(externalId).digest('hex').slice(0, 8)
  return {
    externalId,
    provider: event.source,
    slug: makeSlug(event.title, suffix),
    title: event.title,
    category: event.category,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    venueName: event.venueName,
    address: event.address,
    city: candidate.city,
    region: candidate.region,
    countryCode: candidate.countryCode,
    latitude: event.latitude,
    longitude: event.longitude,
    sourceUrl: event.sourceUrl,
    imageUrl: event.imageUrl,
    sourceScore: event.sourceScore,
    alsoListedBy,
  }
}

// One ingest cycle: fetch, filter, dedupe, upsert, summarize, record the run, then purge the listing cache.
// A failing source is recorded and skipped. The cycle throws only when a store call fails.
export async function runAgentCycle(options: RunAgentCycleOptions): Promise<AgentRunResult> {
  const { config, fetchImpl, now, llm } = options
  const store = options.store ?? postgresAgentStore
  const secrets = [
    config.TICKETMASTER_API_KEY,
    config.ANTHROPIC_API_KEY,
    config.SOCRATA_KING_COUNTY_APP_TOKEN,
    config.SOCRATA_SEATTLE_APP_TOKEN,
  ]
  const useTicketmaster = config.TICKETMASTER_API_KEY !== ''
  const icsUrls = config.ICS_SOURCE_URLS
  const useSocrata = config.SOCRATA_SOURCES_ENABLED

  if (!useTicketmaster && icsUrls.length === 0 && !useSocrata) {
    const result: AgentRunResult = { status: 'no_sources', eventsUpserted: 0, summariesWritten: 0, error: null }
    await store.recordRun({ startedAt: now, finishedAt: new Date(), ...result })
    console.log('No event sources configured. Set SOCRATA_SOURCES_ENABLED=true, TICKETMASTER_API_KEY, or ICS_SOURCE_URLS.')
    return result
  }

  const failures: string[] = []
  const incoming: Candidate[] = []
  const to = new Date(now.getTime() + config.AGENT_LOOKAHEAD_DAYS * MS_PER_DAY)

  if (useTicketmaster) {
    // One search per place, centred on the place, at the regional radius so the regional and national
    // tiers get events. Scope (local, regional, national) is set when the listing is read.
    // An empty places table makes no request.
    const places = await store.listPlaces()
    for (const place of places) {
      try {
        const events = await fetchTicketmasterEvents({
          apiKey: config.TICKETMASTER_API_KEY,
          lat: place.latitude,
          lng: place.longitude,
          radiusKm: REGIONAL_RADIUS_KM,
          from: now,
          to,
          fetchImpl,
        })
        const fallback = { city: place.name, region: place.region, countryCode: place.countryCode }
        const center = { lat: place.latitude, lng: place.longitude }
        for (const event of events) {
          if (
            withinRadius(event, center, REGIONAL_RADIUS_KM) &&
            withinLookahead(event.startsAt, now, config.AGENT_LOOKAHEAD_DAYS)
          ) {
            incoming.push(toCandidate(event, fallback))
          }
        }
      } catch (error) {
        failures.push(`ticketmaster(${place.slug}): ${describeError(error, secrets)}`)
      }
    }
  }

  if (useSocrata) {
    // The built-in open-data datasets. Each dataset fails on its own, and the other datasets still run.
    // The request window is padded by a day on each side. The exact window is applied after the rows are mapped.
    const fallback = { city: SOCRATA_CITY, region: SOCRATA_REGION, countryCode: SOCRATA_COUNTRY_CODE }
    const datasets = SOCRATA_DATASETS.filter((item) => item.optInSetting === null || config[item.optInSetting])
    const crawlDelayMs = options.socrataCrawlDelayMs ?? SOCRATA_CRAWL_DELAY_MS
    for (const [index, dataset] of datasets.entries()) {
      try {
        if (index > 0 && crawlDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, crawlDelayMs))
        }
        const events = await fetchSocrataEvents({
          dataset,
          appToken: config[dataset.tokenSetting],
          fetchImpl,
          from: new Date(now.getTime() - MS_PER_DAY),
          to: new Date(to.getTime() + MS_PER_DAY),
        })
        for (const event of events) {
          if (withinLookahead(event.startsAt, now, config.AGENT_LOOKAHEAD_DAYS)) {
            incoming.push(toCandidate(event, fallback))
          }
        }
      } catch (error) {
        failures.push(`socrata(${dataset.key}): ${describeError(error, secrets)}`)
      }
    }
  }

  if (icsUrls.length > 0) {
    const ics = await fetchIcsEvents({ urls: icsUrls, fetchImpl, now })
    if (ics.failedCount > 0) {
      failures.push(`ics: ${ics.failedCount} feed(s) failed`)
    }
    // iCal feeds are kept without a distance check: the operator chose each feed.
    const fallback = {
      city: config.EVENTLOG_LOCALITY_NAME,
      region: null,
      countryCode: config.EVENTLOG_LOCALITY_COUNTRY_CODE,
    }
    for (const event of ics.events) {
      if (withinLookahead(event.startsAt, now, config.AGENT_LOOKAHEAD_DAYS)) {
        incoming.push(toCandidate(event, fallback))
      }
    }
  }

  // Existing rows are read for the window around every candidate start, so duplicates can be seen.
  const starts = incoming.map((candidate) => candidate.startsAt.getTime())
  const existing =
    starts.length > 0
      ? await store.listAgentEventsInWindow(
          new Date(Math.min(...starts) - DUPLICATE_WINDOW_MS),
          new Date(Math.max(...starts) + DUPLICATE_WINDOW_MS),
        )
      : []
  const plan = planIngest(incoming, existing)
  const eventsUpserted = await store.upsertAgentEvents(
    plan.inserts.map(({ candidate, alsoListedBy }) => toRow(candidate, alsoListedBy)),
  )
  for (const add of plan.alsoListedAdds) {
    await store.addAlsoListedBy(add.id, add.provider)
  }

  let summariesWritten = 0
  if (llm) {
    const candidates = await store.listEventsNeedingSummary(config.AGENT_MAX_SUMMARIES_PER_RUN)
    for (const candidate of candidates) {
      try {
        const summary = await llm(candidate)
        await store.setSummary(candidate.id, summary, summaryHash(candidate))
        summariesWritten += 1
      } catch (error) {
        // The old summary and its hash stay, so the next run retries this event.
        console.error(`Summary skipped for event ${candidate.id}: ${describeError(error, secrets)}`)
      }
    }
  }

  const status: AgentRunStatus = failures.length > 0 ? 'partial' : 'ok'
  const error = failures.length > 0 ? failures.join('; ') : null
  await store.recordRun({
    startedAt: now,
    finishedAt: new Date(),
    status,
    eventsUpserted,
    summariesWritten,
    error,
  })

  if (config.APP_BASE_URL && config.REVALIDATE_SECRET) {
    await purgeListingCache(fetchImpl, config.APP_BASE_URL, config.REVALIDATE_SECRET, secrets)
  }

  return { status, eventsUpserted, summariesWritten, error }
}

// Asks the web app to expire the listing cache. A failure is logged and does not change the run status.
async function purgeListingCache(
  fetchImpl: typeof fetch,
  baseUrl: string,
  secret: string,
  secrets: string[],
): Promise<void> {
  try {
    const response = await fetchImpl(`${baseUrl}/api/revalidate`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${secret}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ tags: [EVENTS_LIST_TAG] }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      console.error(`Cache purge failed with HTTP ${response.status}`)
    }
  } catch (error) {
    console.error(`Cache purge failed: ${describeError(error, secrets)}`)
  }
}
