import { describe, expect, it, vi } from 'vitest'
import { AuthRequiredError } from '@/lib/auth/guards'
import { setReaction, type ReactionsStore } from '@/lib/reactions/service'

function fakeStore() {
  const findPublishedEvent = vi.fn(async (eventId: string) => ({ id: eventId }))
  const writeReaction = vi.fn(async () => ({ goingCount: 0, interestedCount: 0 }))
  const store: ReactionsStore = { findPublishedEvent, writeReaction }
  return { store, findPublishedEvent, writeReaction }
}

describe('setReaction without a signed-in actor', () => {
  it.each(['going', 'interested', 'not_for_me', null] as const)(
    'throws AuthRequiredError for %s and never touches the store',
    async (reaction) => {
      const { store, findPublishedEvent, writeReaction } = fakeStore()
      await expect(setReaction(null, 'event-1', reaction, store)).rejects.toBeInstanceOf(AuthRequiredError)
      expect(findPublishedEvent).not.toHaveBeenCalled()
      expect(writeReaction).not.toHaveBeenCalled()
    },
  )
})
