import { getSql } from '@/db/client'
import { loadInterests } from '@/lib/interests/store'
import type { Reaction, RankableEvent, UserSignals } from '@/lib/ranking/ranking'

export const FEED_WINDOW_DAYS = 30
export const FEED_CANDIDATE_LIMIT = 500
export const SIGNAL_REACTION_LIMIT = 500

const DAY_MS = 24 * 60 * 60 * 1000

export type FeedEvent = RankableEvent & {
  slug: string
  title: string
  endsAt: Date | null
  venueName: string | null
}

// The candidate pool for the personal feed: the most popular published events in the next 30 days.
// Ranking runs in memory over this set, so the set is capped at FEED_CANDIDATE_LIMIT.
export async function loadFeedCandidates(now: Date): Promise<FeedEvent[]> {
  const until = new Date(now.getTime() + FEED_WINDOW_DAYS * DAY_MS)
  const rows = await getSql()<
    {
      id: string
      slug: string
      title: string
      category: string
      starts_at: Date
      ends_at: Date | null
      venue_name: string | null
      going_count: number
      interested_count: number
    }[]
  >`
    SELECT id, slug, title, category, starts_at, ends_at, venue_name, going_count, interested_count
    FROM events
    WHERE status = 'published' AND starts_at >= ${now} AND starts_at < ${until}
    ORDER BY (2 * going_count + interested_count) DESC, starts_at ASC, id ASC
    LIMIT ${FEED_CANDIDATE_LIMIT}
  `
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    venueName: row.venue_name,
    goingCount: row.going_count,
    interestedCount: row.interested_count,
  }))
}

// The user's interests and their most recent reactions, which drive the personal score.
export async function loadUserSignals(userId: string): Promise<UserSignals> {
  const [interests, rows] = await Promise.all([
    loadInterests(userId),
    getSql()<{ event_id: string; category: string; reaction: Reaction }[]>`
      SELECT r.event_id, e.category, r.reaction
      FROM reactions r
      JOIN events e ON e.id = r.event_id
      WHERE r.user_id = ${userId}
      ORDER BY r.updated_at DESC
      LIMIT ${SIGNAL_REACTION_LIMIT}
    `,
  ])
  return {
    interests,
    reactions: rows.map((row) => ({
      eventId: row.event_id,
      category: row.category,
      reaction: row.reaction,
    })),
  }
}
