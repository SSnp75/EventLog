import { getSql } from '@/db/client'
import type { EventsStore } from './service'

export type PublishedEvent = {
  id: string
  slug: string
  title: string
  description: string | null
  category: string
  startsAt: string
  endsAt: string | null
  venueName: string | null
  address: string | null
  city: string
  sourceUrl: string | null
  goingCount: number
  interestedCount: number
}

// Only published events are visible. Hidden and removed events look like missing ones.
export async function findPublishedEventBySlug(slug: string): Promise<PublishedEvent | null> {
  const [row] = await getSql()<
    {
      id: string
      slug: string
      title: string
      description: string | null
      category: string
      starts_at: Date
      ends_at: Date | null
      venue_name: string | null
      address: string | null
      city: string
      source_url: string | null
      going_count: number
      interested_count: number
    }[]
  >`
    SELECT id, slug, title, description, category, starts_at, ends_at, venue_name,
      address, city, source_url, going_count, interested_count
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
    category: row.category,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at ? row.ends_at.toISOString() : null,
    venueName: row.venue_name,
    address: row.address,
    city: row.city,
    sourceUrl: row.source_url,
    goingCount: row.going_count,
    interestedCount: row.interested_count,
  }
}

export const postgresEventsStore: EventsStore = {
  async insertEvent(row) {
    const [inserted] = await getSql()<{ slug: string }[]>`
      INSERT INTO events (
        slug, title, description, category, starts_at, ends_at, venue_name, address,
        city, source_url, image_url, source, author_id, status
      )
      VALUES (
        ${row.slug}, ${row.title}, ${row.description}, ${row.category}, ${row.startsAt},
        ${row.endsAt}, ${row.venueName}, ${row.address}, ${row.city}, ${row.sourceUrl},
        ${row.imageUrl}, ${row.source}, ${row.authorId}, ${row.status}
      )
      RETURNING slug
    `
    return { slug: inserted.slug }
  },
}
