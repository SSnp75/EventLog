'use server'

import { updateTag } from 'next/cache'
import { z } from 'zod'
import { AuthRequiredError } from '@/lib/auth/guards'
import { getCurrentUser } from '@/lib/auth/current-user'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { EventNotFoundError, setReaction, type ReactionCounts } from '@/lib/reactions/service'
import { postgresReactionsStore } from '@/lib/reactions/store'

const reactionInput = z.object({
  eventId: z.uuid(),
  reaction: z.enum(['going', 'interested', 'not_for_me']).nullable(),
})

export type ReactionResult =
  | { ok: true; counts: ReactionCounts }
  | { ok: false; error: 'auth_required' | 'not_found' | 'invalid' }

// Sets the signed-in user's reaction to an event. null clears it.
export async function setReactionAction(eventId: string, reaction: 'going' | 'interested' | 'not_for_me' | null): Promise<ReactionResult> {
  const parsed = reactionInput.safeParse({ eventId, reaction })
  if (!parsed.success) {
    return { ok: false, error: 'invalid' }
  }
  const actor = await getCurrentUser()
  try {
    const counts = await setReaction(actor, parsed.data.eventId, parsed.data.reaction, postgresReactionsStore)
    // updateTag is the Server Action API for read-your-own-writes (see FEAT-2 findings).
    updateTag(`event:${parsed.data.eventId}`)
    updateTag(EVENTS_LIST_TAG)
    return { ok: true, counts }
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return { ok: false, error: 'auth_required' }
    }
    if (error instanceof EventNotFoundError) {
      return { ok: false, error: 'not_found' }
    }
    throw error
  }
}
