import { getSql } from '@/db/client'
import type { Category } from '@/lib/categories'
import type { Place } from '@/lib/places/place'
import { listPlaces as loadPlaces } from '@/lib/places/store'
import type { ExistingAgentEvent } from './dedupe'

export type AgentEventRow = {
  // Stored as "<provider>:<id>", for example "ticketmaster:Z7r9jZ1A7abc". The upsert key is (source, external_id).
  externalId: string
  provider: 'ticketmaster' | 'ics' | 'socrata'
  slug: string
  title: string
  category: Category
  startsAt: Date
  endsAt: Date | null
  venueName: string | null
  address: string | null
  city: string
  region: string | null
  countryCode: string | null
  latitude: number | null
  longitude: number | null
  sourceUrl: string | null
  imageUrl: string | null
  sourceScore: number | null
  alsoListedBy: string[]
}

export type SummaryCandidate = {
  id: string
  title: string
  startsAt: Date
  venueName: string | null
  address: string | null
  category: Category
}

export type AgentRunRecord = {
  startedAt: Date
  finishedAt: Date
  status: 'ok' | 'partial' | 'no_sources'
  eventsUpserted: number
  summariesWritten: number
  error: string | null
}

export interface AgentStore {
  upsertAgentEvents(rows: AgentEventRow[]): Promise<number>
  listEventsNeedingSummary(limit: number): Promise<SummaryCandidate[]>
  setSummary(id: string, summary: string, hash: string): Promise<void>
  recordRun(run: AgentRunRecord): Promise<void>
  listPlaces(): Promise<Place[]>
  // Agent rows in any status whose start falls in the window. Used to find duplicates before an insert.
  listAgentEventsInWindow(from: Date, to: Date): Promise<ExistingAgentEvent[]>
  addAlsoListedBy(id: string, provider: string): Promise<void>
}

export const postgresAgentStore: AgentStore = {
  // One transaction for the batch. The update list leaves out status, summary, summary_hash, and
  // also_listed_by, so an admin's hide or remove and the duplicate record survive every later run.
  upsertAgentEvents(rows) {
    return getSql().begin(async (tx) => {
      for (const row of rows) {
        await tx`
          INSERT INTO events (
            slug, title, category, starts_at, ends_at, venue_name, address, city,
            latitude, longitude, source_url, image_url, source, external_id,
            provider, region, country_code, source_score, also_listed_by
          )
          VALUES (
            ${row.slug}, ${row.title}, ${row.category}, ${row.startsAt}, ${row.endsAt},
            ${row.venueName}, ${row.address}, ${row.city}, ${row.latitude}, ${row.longitude},
            ${row.sourceUrl}, ${row.imageUrl}, 'agent', ${row.externalId},
            ${row.provider}, ${row.region}, ${row.countryCode}, ${row.sourceScore},
            ${row.alsoListedBy}::text[]
          )
          ON CONFLICT (source, external_id) WHERE external_id IS NOT NULL
          DO UPDATE SET
            title = EXCLUDED.title,
            category = EXCLUDED.category,
            starts_at = EXCLUDED.starts_at,
            ends_at = EXCLUDED.ends_at,
            venue_name = EXCLUDED.venue_name,
            address = EXCLUDED.address,
            latitude = EXCLUDED.latitude,
            longitude = EXCLUDED.longitude,
            source_url = EXCLUDED.source_url,
            image_url = EXCLUDED.image_url,
            provider = EXCLUDED.provider,
            region = EXCLUDED.region,
            country_code = EXCLUDED.country_code,
            source_score = EXCLUDED.source_score,
            updated_at = now()
        `
      }
      return rows.length
    })
  },

  async listPlaces() {
    return loadPlaces()
  },

  async listAgentEventsInWindow(from, to) {
    const rows = await getSql()<
      {
        id: string
        external_id: string
        title: string
        starts_at: Date
        venue_name: string | null
        latitude: number | null
        longitude: number | null
        provider: 'ticketmaster' | 'ics' | 'socrata'
      }[]
    >`
      SELECT id, external_id, title, starts_at, venue_name, latitude, longitude, provider
      FROM events
      WHERE source = 'agent'
        AND provider IS NOT NULL
        AND starts_at BETWEEN ${from} AND ${to}
    `
    return rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      // Drops the "<provider>:" prefix that the upsert adds.
      externalId: row.external_id.slice(row.external_id.indexOf(':') + 1),
      title: row.title,
      startsAt: row.starts_at,
      venueName: row.venue_name,
      latitude: row.latitude,
      longitude: row.longitude,
    }))
  },

  async addAlsoListedBy(id, provider) {
    await getSql()`
      UPDATE events
      SET also_listed_by = array_append(also_listed_by, ${provider}::text), updated_at = now()
      WHERE id = ${id} AND NOT (${provider}::text = ANY(also_listed_by))
    `
  },

  // Published agent events starting from now whose summary is missing or was written from older
  // fields. The SQL hash must match summaryHash in summarize.ts: title|ISO start|venue|category.
  async listEventsNeedingSummary(limit) {
    const rows = await getSql()<
      {
        id: string
        title: string
        starts_at: Date
        venue_name: string | null
        address: string | null
        category: Category
      }[]
    >`
      SELECT id, title, starts_at, venue_name, address, category
      FROM events
      WHERE source = 'agent'
        AND status = 'published'
        AND starts_at >= now()
        AND (
          summary IS NULL
          OR summary_hash IS DISTINCT FROM encode(
            sha256(convert_to(
              title || '|' || to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                || '|' || coalesce(venue_name, '') || '|' || category,
              'UTF8'
            )),
            'hex'
          )
        )
      ORDER BY starts_at ASC
      LIMIT ${limit}
    `
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: row.starts_at,
      venueName: row.venue_name,
      address: row.address,
      category: row.category,
    }))
  },

  async setSummary(id, summary, hash) {
    await getSql()`
      UPDATE events
      SET summary = ${summary}, summary_hash = ${hash}, summary_generated_at = now(), updated_at = now()
      WHERE id = ${id}
    `
  },

  async recordRun(run) {
    await getSql()`
      INSERT INTO agent_runs (started_at, finished_at, status, events_upserted, summaries_written, error)
      VALUES (${run.startedAt}, ${run.finishedAt}, ${run.status}, ${run.eventsUpserted},
        ${run.summariesWritten}, ${run.error})
    `
  },
}
