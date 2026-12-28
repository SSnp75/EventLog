import { describe, expect, it, vi } from 'vitest'
import { AuthRequiredError, ForbiddenError } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
import type { CreateEventInput } from '@/lib/events/validation'
import { EventNotFoundError } from '@/lib/events/errors'
import {
  canOwnerChange,
  removeOwnEvent,
  updateOwnEvent,
  type OwnedEventsStore,
  type OwnershipRow,
} from '@/lib/events/service'

const owner = 'owner-1'
const other = 'other-2'

const ownPublished: OwnershipRow = { source: 'user', authorId: owner, status: 'published' }

describe('canOwnerChange', () => {
  it.each([
    ['the owner of a published user event', ownPublished, owner, { ok: true }],
    ['a non-owner', ownPublished, other, { ok: false, reason: 'forbidden' }],
    [
      'the author of an agent event',
      { source: 'agent', authorId: owner, status: 'published' },
      owner,
      { ok: false, reason: 'forbidden' },
    ],
    [
      'an admin who did not author the event',
      { source: 'user', authorId: other, status: 'published' },
      'admin-3',
      { ok: false, reason: 'forbidden' },
    ],
    [
      'a user event with no author',
      { source: 'user', authorId: null, status: 'published' },
      owner,
      { ok: false, reason: 'forbidden' },
    ],
    [
      'the owner of a hidden event',
      { source: 'user', authorId: owner, status: 'hidden' },
      owner,
      { ok: false, reason: 'not_found' },
    ],
    [
      'the owner of a removed event',
      { source: 'user', authorId: owner, status: 'removed' },
      owner,
      { ok: false, reason: 'not_found' },
    ],
    ['a missing event', null, owner, { ok: false, reason: 'not_found' }],
  ] as const)('%s', (_label, row, actorId, expected) => {
    expect(canOwnerChange(row, actorId)).toEqual(expected)
  })
})

const user: User = { id: owner, email: 'host@example.com', displayName: 'Host' }

const fields: CreateEventInput & { city: string } = {
  title: 'Edited title',
  description: undefined,
  category: 'music',
  startsAt: new Date('2030-03-01T02:00:00Z'),
  endsAt: undefined,
  venueName: undefined,
  address: undefined,
  city: 'San Francisco, CA',
  sourceUrl: undefined,
  imageUrl: undefined,
}

function fakeStore(result: Awaited<ReturnType<OwnedEventsStore['updateOwnedEvent']>>) {
  const updateOwnedEvent = vi.fn(async () => result)
  const removeOwnedEvent = vi.fn(async () => result)
  const store: OwnedEventsStore = { updateOwnedEvent, removeOwnedEvent }
  return { store, updateOwnedEvent, removeOwnedEvent }
}

describe('updateOwnEvent', () => {
  it('throws AuthRequiredError without an actor and never touches the store', async () => {
    const { store, updateOwnedEvent } = fakeStore({ ok: true, slug: 'a' })
    await expect(updateOwnEvent(null, 'event-1', fields, store)).rejects.toBeInstanceOf(AuthRequiredError)
    expect(updateOwnedEvent).not.toHaveBeenCalled()
  })

  it('passes the acting user id to the store and returns the slug', async () => {
    const { store, updateOwnedEvent } = fakeStore({ ok: true, slug: 'kept-slug' })
    await expect(updateOwnEvent(user, 'event-1', fields, store)).resolves.toEqual({ slug: 'kept-slug' })
    expect(updateOwnedEvent).toHaveBeenCalledWith('event-1', owner, expect.objectContaining({ title: 'Edited title', endsAt: null }))
  })

  it('throws ForbiddenError when the store refuses a non-owner', async () => {
    const { store } = fakeStore({ ok: false, reason: 'forbidden' })
    await expect(updateOwnEvent(user, 'event-1', fields, store)).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('throws EventNotFoundError when the store reports a hidden or removed event', async () => {
    const { store } = fakeStore({ ok: false, reason: 'not_found' })
    await expect(updateOwnEvent(user, 'event-1', fields, store)).rejects.toBeInstanceOf(EventNotFoundError)
  })
})

describe('removeOwnEvent', () => {
  it('throws AuthRequiredError without an actor and never touches the store', async () => {
    const { store, removeOwnedEvent } = fakeStore({ ok: true, slug: 'a' })
    await expect(removeOwnEvent(null, 'event-1', store)).rejects.toBeInstanceOf(AuthRequiredError)
    expect(removeOwnedEvent).not.toHaveBeenCalled()
  })

  it('throws ForbiddenError when the store refuses a non-owner', async () => {
    const { store } = fakeStore({ ok: false, reason: 'forbidden' })
    await expect(removeOwnEvent(user, 'event-1', store)).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('resolves when the store removes the event', async () => {
    const { store, removeOwnedEvent } = fakeStore({ ok: true, slug: 'a' })
    await expect(removeOwnEvent(user, 'event-1', store)).resolves.toBeUndefined()
    expect(removeOwnedEvent).toHaveBeenCalledWith('event-1', owner)
  })
})
