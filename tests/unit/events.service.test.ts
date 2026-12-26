import { describe, expect, it, vi } from 'vitest'
import { AuthRequiredError } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
import { createEvent, type EventsStore, type NewEventRow } from '@/lib/events/service'
import type { CreateEventInput } from '@/lib/events/validation'

const input: CreateEventInput & { city: string } = {
  title: 'Board game night',
  category: 'community',
  startsAt: new Date('2030-03-01T02:00:00Z'),
  endsAt: undefined,
  description: undefined,
  venueName: 'Library',
  address: undefined,
  sourceUrl: undefined,
  imageUrl: undefined,
  city: 'San Francisco, CA',
}

const user: User = { id: 'user-42', email: 'host@example.com', displayName: 'Host' }

function fakeStore() {
  const insertEvent = vi.fn(async (row: NewEventRow) => ({ slug: row.slug }))
  const store: EventsStore = { insertEvent }
  return { store, insertEvent }
}

describe('createEvent', () => {
  it('throws AuthRequiredError without an actor and never touches the store', async () => {
    const { store, insertEvent } = fakeStore()
    await expect(createEvent(null, input, store)).rejects.toBeInstanceOf(AuthRequiredError)
    expect(insertEvent).not.toHaveBeenCalled()
  })

  it('inserts a published user event authored by the actor', async () => {
    const { store, insertEvent } = fakeStore()
    const result = await createEvent(user, input, store)

    expect(insertEvent).toHaveBeenCalledTimes(1)
    const row = insertEvent.mock.calls[0][0]
    expect(row.status).toBe('published')
    expect(row.source).toBe('user')
    expect(row.authorId).toBe('user-42')
    expect(row.city).toBe('San Francisco, CA')
    expect(row.endsAt).toBeNull()
    expect(row.slug).toMatch(/^board-game-night-[0-9a-z]{8}$/)
    expect(result).toEqual({ slug: row.slug })
  })
})
