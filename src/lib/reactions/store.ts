import { getSql } from '@/db/client'
import type { Reaction } from '@/lib/ranking/ranking'
import { counterDeltas, EventNotFoundError, type ReactionCounts, type ReactionsStore } from './service'

export const postgresReactionsStore: ReactionsStore = {
  async findPublishedEvent(eventId) {
    const [row] = await getSql()<{ id: string }[]>`
      SELECT id FROM events WHERE id = ${eventId} AND status = 'published'
    `
    return row ?? null
  },
  writeReaction(userId, eventId, reaction) {
    return writeReactionRow(userId, eventId, reaction)
  },
}

// The reaction the user currently has on the event, or null.
export async function loadUserReaction(userId: string, eventId: string): Promise<Reaction | null> {
  const [row] = await getSql()<{ reaction: Reaction }[]>`
    SELECT reaction FROM reactions WHERE user_id = ${userId} AND event_id = ${eventId}
  `
  return row?.reaction ?? null
}

// One transaction: set or remove the user's row, then move the event counters by the old-to-new delta.
async function writeReactionRow(
  userId: string,
  eventId: string,
  reaction: Reaction | null,
): Promise<ReactionCounts> {
  return getSql().begin(async (tx) => {
    // Lock the event row first. Writes for one event run one at a time, so the previous value
    // read below is current and the counters keep matching the row count, even on a first write.
    const [event] = await tx<{ id: string }[]>`
      SELECT id FROM events WHERE id = ${eventId} AND status = 'published' FOR UPDATE
    `
    if (!event) {
      throw new EventNotFoundError()
    }
    const [previous] = await tx<{ reaction: Reaction }[]>`
      SELECT reaction FROM reactions WHERE user_id = ${userId} AND event_id = ${eventId} FOR UPDATE
    `
    const before = previous?.reaction ?? null
    if (reaction === null) {
      await tx`DELETE FROM reactions WHERE user_id = ${userId} AND event_id = ${eventId}`
    } else {
      await tx`
        INSERT INTO reactions (user_id, event_id, reaction)
        VALUES (${userId}, ${eventId}, ${reaction})
        ON CONFLICT (user_id, event_id)
        DO UPDATE SET reaction = EXCLUDED.reaction, updated_at = now()
      `
    }
    const delta = counterDeltas(before, reaction)
    const [counts] = await tx<{ going_count: number; interested_count: number }[]>`
      UPDATE events
      SET going_count = going_count + ${delta.going}::int,
          interested_count = interested_count + ${delta.interested}::int
      WHERE id = ${eventId}
      RETURNING going_count, interested_count
    `
    return { goingCount: counts.going_count, interestedCount: counts.interested_count }
  })
}
