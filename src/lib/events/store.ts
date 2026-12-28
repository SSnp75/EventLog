import { getSql } from '@/db/client'
import { getConfig } from '@/lib/config'
import { needsKingCountyLegend } from '@/lib/events/attribution'
import type { EventsStore } from './service'

export type PublishedEvent = {
  id: string
  slug: string
  title: string
  description: string | null
  summary: string | null
  category: string
  startsAt: string
  endsAt: string | null
  venueName: string | null
  address: string | null
  city: string
  sourceUrl: string | null
  imageUrl: string | null
  goingCount: number
  interestedCount: number
  kingCountyLegend: boolean
}

// Only published events are visible. Hidden and removed events look like missing ones.
export async function findPublishedEventBySlug(slug: string): Promise<PublishedEvent | null> {
  const [row] = await getSql()<
    {
      id: string
      slug: string
      title: string
      description: string | null
      summary: string | null
      category: string
      starts_at: Date
      ends_at: Date | null
      venue_name: string | null
      address: string | null
      city: string
      source_url: string | null
      image_url: string | null
      going_count: number
      interested_count: number
      external_id: string | null
    }[]
  >`
    SELECT id, slug, title, description, summary, category, starts_at, ends_at, venue_name,
      address, city, source_url, image_url, going_count, interested_count, external_id
    FROM events
    WHERE slug = ${slug} AND status = 'published'
  `
  if (!row) {
    return null
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    summary: row.summary,
    category: row.category,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at ? row.ends_at.toISOString() : null,
    venueName: row.venue_name,
    address: row.address,
    city: row.city,
    sourceUrl: row.source_url,
    imageUrl: row.image_url,
    goingCount: row.going_count,
    interestedCount: row.interested_count,
    kingCountyLegend: needsKingCountyLegend(row.external_id),
  }
}

export type SitemapRow = { slug: string; updatedAt: Date }

// Published events that ended within the last day, plus everything still upcoming.
// The LIMIT lets the sitemap builder see a count at the protocol maximum and refuse to build.
export async function findSitemapRows(limit: number): Promise<SitemapRow[]> {
  const rows = await getSql()<{ slug: string; updated_at: Date }[]>`
    SELECT slug, updated_at
    FROM events
    WHERE status = 'published' AND coalesce(ends_at, starts_at) >= now() - interval '1 day'
    ORDER BY starts_at ASC, id ASC
    LIMIT ${limit}
  `
  return rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at }))
}

export const postgresEventsStore: EventsStore = {
  async insertEvent(row) {
    const [inserted] = await getSql()<{ slug: string }[]>`
      INSERT INTO events (
        slug, title, description, category, starts_at, ends_at, venue_name, address,
        city, source_url, image_url, source, author_id, status, country_code
      )
      VALUES (
        ${row.slug}, ${row.title}, ${row.description}, ${row.category}, ${row.startsAt},
        ${row.endsAt}, ${row.venueName}, ${row.address}, ${row.city}, ${row.sourceUrl},
        ${row.imageUrl}, ${row.source}, ${row.authorId}, ${row.status},
        ${getConfig().EVENTLOG_LOCALITY_COUNTRY_CODE}
      )
      RETURNING slug
    `
    return { slug: inserted.slug }
  },
}
