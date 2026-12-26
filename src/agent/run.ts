import { createHash } from 'node:crypto'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import type { Config } from '@/lib/config'
import { makeSlug } from '@/lib/events/slug'
import { withinLookahead, withinRadius, type NormalizedEvent } from './normalize'
import { fetchIcsEvents } from './sources/ics'
import { fetchTicketmasterEvents } from './sources/ticketmaster'
import { postgresAgentStore, type AgentEventRow, type AgentStore } from './store'
import { summaryHash, type SummaryClient } from './summarize'
const MS_PER_DAY = 24 * 60 * 60 * 1000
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
}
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
// The suffix is derived from the external id, so a re-run gives the same slug for the same event.
function toRow(event: NormalizedEvent, config: Config): AgentEventRow {
  const externalId = `${event.source}:${event.externalId}`
  const suffix = createHash('sha256').update(externalId).digest('hex').slice(0, 8)
  return {
    externalId,
    slug: makeSlug(event.title, suffix),
    title: event.title,
    category: event.category,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    venueName: event.venueName,
    address: event.address,
    city: config.EVENTLOG_LOCALITY_NAME,
    latitude: event.latitude,
    longitude: event.longitude,
    sourceUrl: event.sourceUrl,
    imageUrl: event.imageUrl,
  }
}
// One ingest cycle: fetch, filter, upsert, summarize, record the run, then purge the listing cache.
// A failing source is recorded and skipped. The cycle throws only when a store call fails.
export async function runAgentCycle(options: RunAgentCycleOptions): Promise<AgentRunResult> {
  const { config, fetchImpl, now, llm } = options
  const store = options.store ?? postgresAgentStore
  const secrets = [config.TICKETMASTER_API_KEY, config.ANTHROPIC_API_KEY]
  const useTicketmaster = config.TICKETMASTER_API_KEY !== ''
  const icsUrls = config.ICS_SOURCE_URLS
  if (!useTicketmaster && icsUrls.length === 0) {
    const result: AgentRunResult = { status: 'no_sources', eventsUpserted: 0, summariesWritten: 0, error: null }
    await store.recordRun({ startedAt: now, finishedAt: new Date(), ...result })
    console.log('No event sources configured. Set TICKETMASTER_API_KEY or ICS_SOURCE_URLS.')
    return result
  }
  const failures: string[] = []
  const fetched: NormalizedEvent[] = []
  if (useTicketmaster) {
    try {
      const events = await fetchTicketmasterEvents({
        apiKey: config.TICKETMASTER_API_KEY,
        lat: config.EVENTLOG_LOCALITY_LAT,
        lng: config.EVENTLOG_LOCALITY_LNG,
        radiusKm: config.EVENTLOG_RADIUS_KM,
        from: now,
        to: new Date(now.getTime() + config.AGENT_LOOKAHEAD_DAYS * MS_PER_DAY),
        fetchImpl,
      })
      fetched.push(...events)
    } catch (error) {
      failures.push(`ticketmaster: ${describeError(error, secrets)}`)
    }
  }
  if (icsUrls.length > 0) {
    const ics = await fetchIcsEvents({ urls: icsUrls, fetchImpl, now })
    fetched.push(...ics.events)
    if (ics.failedCount > 0) {
      failures.push(`ics: ${ics.failedCount} feed(s) failed`)
    }
  }
  const locality = { lat: config.EVENTLOG_LOCALITY_LAT, lng: config.EVENTLOG_LOCALITY_LNG }
  // iCal feeds are kept without a distance check: the operator chose each feed.
  const kept = fetched.filter(
    (event) =>
      withinLookahead(event.startsAt, now, config.AGENT_LOOKAHEAD_DAYS) &&
      (event.source === 'ics' || withinRadius(event, locality, config.EVENTLOG_RADIUS_KM)),
  )
  const eventsUpserted = await store.upsertAgentEvents(kept.map((event) => toRow(event, config)))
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
