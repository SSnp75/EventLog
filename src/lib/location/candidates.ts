import { getSql } from '@/db/client'
import { needsKingCountyLegend } from '@/lib/events/attribution'
import type { Place } from '@/lib/places/place'
import type { RankableEvent } from '@/lib/ranking/ranking'

// Upper bound on events loaded per place. Ranking runs in memory over this set.
export const PLACE_CANDIDATE_LIMIT = 2000

export type PlaceCandidate = RankableEvent & {
  slug: string
  title: string
  summary: string | null
  endsAt: Date | null
  venueName: string | null
  city: string
  countryCode: string
  latitude: number | null
  longitude: number | null
  sourceScore: number | null
  kingCountyLegend: boolean
}

// Upcoming published events in the place's country that have coordinates or a city matching the place name.
// Scope and order are applied later by rankForPlace. Earliest starts come first when the cap cuts the list.
export async function loadPlaceCandidates(place: Place, now: Date, q: string): Promise<PlaceCandidate[]> {
  const sql = getSql()
  // The expression must match events_search_idx exactly, or the GIN index is not used.
  const search = q
    ? sql`AND to_tsvector('english', title || ' ' || coalesce(venue_name, '') || ' ' || category)
          @@ plainto_tsquery('english', ${q})`
    : sql``
  const rows = await sql<
    {
      id: string
      slug: string
      title: string
      summary: string | null
      category: string
      starts_at: Date
      ends_at: Date | null
      venue_name: string | null
      city: string
      country_code: string
      latitude: number | null
      longitude: number | null
      source_score: number | null
      going_count: number
      interested_count: number
      external_id: string | null
    }[]
  >`
    SELECT id, slug, title, summary, category, starts_at, ends_at, venue_name, city, country_code,
      latitude, longitude, source_score, going_count, interested_count, external_id
    FROM events
    WHERE status = 'published'
      AND starts_at >= ${now}
      AND country_code = ${place.countryCode}
      AND (latitude IS NOT NULL OR lower(city) = lower(${place.name}))
      ${search}
    ORDER BY starts_at ASC, id ASC
    LIMIT ${PLACE_CANDIDATE_LIMIT}
  `
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    category: row.category,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    venueName: row.venue_name,
    city: row.city,
    countryCode: row.country_code,
    latitude: row.latitude,
    longitude: row.longitude,
    sourceScore: row.source_score,
    goingCount: row.going_count,
    interestedCount: row.interested_count,
    kingCountyLegend: needsKingCountyLegend(row.external_id),
  }))
}
