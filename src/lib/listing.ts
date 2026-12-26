import { unstable_cache } from 'next/cache'
import { getSql } from '@/db/client'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'

export const LISTING_PAGE_SIZE = 20
export const LISTING_REVALIDATE_SECONDS = 60
export const MAX_QUERY_LENGTH = 100
export const MAX_PAGE = 100

export type ListingQuery = { q: string; page: number }

export type ListingCard = {
  id: string
  slug: string
  title: string
  startsAt: string
  endsAt: string | null
  venueName: string | null
  category: string
  goingCount: number
  interestedCount: number
}

export type ListingPage = { events: ListingCard[]; hasNextPage: boolean }

// Uncached query. Integration tests call this directly. Pages use getGeneralListing.
export async function loadGeneralListing({ q, page }: ListingQuery): Promise<ListingPage> {
  const sql = getSql()
  const offset = (page - 1) * LISTING_PAGE_SIZE
  // The expression must match events_search_idx exactly, or the GIN index is not used.
  const search = q
    ? sql`AND to_tsvector('english', title || ' ' || coalesce(venue_name, '') || ' ' || category)
          @@ plainto_tsquery('english', ${q})`
    : sql``
  // One extra row tells whether a next page exists without a COUNT(*).
  const rows = await sql<
    {
      id: string
      slug: string
      title: string
      starts_at: Date
      ends_at: Date | null
      venue_name: string | null
      category: string
      going_count: number
      interested_count: number
    }[]
  >`
    SELECT id, slug, title, starts_at, ends_at, venue_name, category, going_count, interested_count
    FROM events
    WHERE status = 'published' AND starts_at >= now() ${search}
    ORDER BY (2 * going_count + interested_count) DESC, starts_at ASC, id ASC
    LIMIT ${LISTING_PAGE_SIZE + 1} OFFSET ${offset}
  `
  const hasNextPage = rows.length > LISTING_PAGE_SIZE
  const events = rows.slice(0, LISTING_PAGE_SIZE).map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at ? row.ends_at.toISOString() : null,
    venueName: row.venue_name,
    category: row.category,
    goingCount: row.going_count,
    interestedCount: row.interested_count,
  }))
  return { events, hasNextPage }
}

// Cache key includes the arguments, so each (q, page) pair is cached separately.
export const getGeneralListing = unstable_cache(
  (query: ListingQuery) => loadGeneralListing(query),
  ['general-listing'],
  { tags: [EVENTS_LIST_TAG], revalidate: LISTING_REVALIDATE_SECONDS },
)

// Clamps raw search parameters to safe values.
export function parseListingParams(raw: { q?: string | string[]; page?: string | string[] }): ListingQuery {
  const q = firstValue(raw.q).trim().slice(0, MAX_QUERY_LENGTH)
  const pageNumber = Number.parseInt(firstValue(raw.page) || '1', 10)
  const page = Number.isFinite(pageNumber) ? Math.min(Math.max(pageNumber, 1), MAX_PAGE) : 1
  return { q, page }
}

function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}
