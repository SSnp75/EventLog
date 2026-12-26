import { getSql } from '@/db/client'
import type { Category } from '@/lib/categories'
export type AgentEventRow = {
  // Stored as "<provider>:<id>", for example "ticketmaster:Z7r9jZ1A7abc". The upsert key is (source, external_id).
  externalId: string
  slug: string
  title: string
  category: Category
  startsAt: Date
  endsAt: Date | null
  venueName: string | null
  address: string | null
  city: string
  latitude: number | null
  longitude: number | null
  sourceUrl: string | null
  imageUrl: string | null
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
}
export const postgresAgentStore: AgentStore = {
  // One transaction for the batch. The update list leaves out status, summary, and summary_hash,
  // so an admin's hide or remove survives every later run.
  upsertAgentEvents(rows) {
    return getSql().begin(async (tx) => {
      for (const row of rows) {
        await tx`
          INSERT INTO events (
            slug, title, category, starts_at, ends_at, venue_name, address, city,
            latitude, longitude, source_url, image_url, source, external_id
          )
          VALUES (
            ${row.slug}, ${row.title}, ${row.category}, ${row.startsAt}, ${row.endsAt},
            ${row.venueName}, ${row.address}, ${row.city}, ${row.latitude}, ${row.longitude},
            ${row.sourceUrl}, ${row.imageUrl}, 'agent', ${row.externalId}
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
            updated_at = now()
        `
      }
      return rows.length
    })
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
