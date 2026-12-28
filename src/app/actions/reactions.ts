'use server'

import { z } from 'zod'
import { AuthRequiredError } from '@/lib/auth/guards'
import { getCurrentUser } from '@/lib/auth/current-user'
import { EventNotFoundError, setReaction, type ReactionCounts } from '@/lib/reactions/service'
import { postgresReactionsStore } from '@/lib/reactions/store'
import { checkRateLimits, rateLimitStore, reactionRules, requestClientIp } from '@/lib/ratelimit'

const reactionInput = z.object({
  eventId: z.uuid(),
  reaction: z.enum(['going', 'interested', 'not_for_me']).nullable(),
})

export type ReactionResult =
  | { ok: true; counts: ReactionCounts }
  | { ok: false; error: 'auth_required' | 'not_found' | 'invalid' | 'rate_limited' }

// Sets the signed-in user's reaction to an event. null clears it.
export async function setReactionAction(eventId: string, reaction: 'going' | 'interested' | 'not_for_me' | null): Promise<ReactionResult> {
  const parsed = reactionInput.safeParse({ eventId, reaction })
  if (!parsed.success) {
    return { ok: false, error: 'invalid' }
  }
  const actor = await getCurrentUser()
  // Only signed-in requests are limited here. Anonymous ones fail the auth check in setReaction.
  if (actor) {
    const limit = await checkRateLimits(rateLimitStore, reactionRules(actor.id, await requestClientIp()))
    if (!limit.allowed) {
      return { ok: false, error: 'rate_limited' }
    }
  }
  try {
    const counts = await setReaction(actor, parsed.data.eventId, parsed.data.reaction, postgresReactionsStore)
    // No cache purge here. Counts on other visitors' pages refresh within their cache windows (see README Caching).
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
