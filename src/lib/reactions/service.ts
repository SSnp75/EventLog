import { requireUser } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
import type { Reaction } from '@/lib/ranking/ranking'

export class EventNotFoundError extends Error {
  constructor() {
    super('This event is not available.')
    this.name = 'EventNotFoundError'
  }
}

export type ReactionCounts = { goingCount: number; interestedCount: number }

export interface ReactionsStore {
  findPublishedEvent(eventId: string): Promise<{ id: string } | null>
  writeReaction(userId: string, eventId: string, reaction: Reaction | null): Promise<ReactionCounts>
}

// Change to the going and interested counters when one user's reaction goes from `before` to `after`.
// not_for_me changes neither counter.
export function counterDeltas(
  before: Reaction | null,
  after: Reaction | null,
): { going: number; interested: number } {
  return {
    going: (after === 'going' ? 1 : 0) - (before === 'going' ? 1 : 0),
    interested: (after === 'interested' ? 1 : 0) - (before === 'interested' ? 1 : 0),
  }
}

// Throws AuthRequiredError before the store is touched when there is no actor.
// A null reaction removes the user's reaction to the event.
export async function setReaction(
  actor: User | null,
  eventId: string,
  reaction: Reaction | null,
  store: ReactionsStore,
): Promise<ReactionCounts> {
  const user = requireUser(actor)
  const event = await store.findPublishedEvent(eventId)
  if (!event) {
    throw new EventNotFoundError()
  }
  return store.writeReaction(user.id, event.id, reaction)
}
