import { describe, expect, it, vi } from 'vitest'
import { counterDeltas, EventNotFoundError, setReaction, type ReactionsStore } from '@/lib/reactions/service'
import type { Reaction } from '@/lib/ranking/ranking'
import type { User } from '@/lib/auth/types'

const alice: User = { id: 'alice', email: 'alice@example.com', displayName: 'Alice' }
const bob: User = { id: 'bob', email: 'bob@example.com', displayName: 'Bob' }
const carol: User = { id: 'carol', email: 'carol@example.com', displayName: 'Carol' }

// In-memory store with the same rules as the Postgres store: one row per (user, event),
// counters moved by counterDeltas.
function memoryStore(publishedEventIds: string[]) {
  const rows = new Map<string, Reaction>()
  const counts = new Map<string, { going: number; interested: number }>()
  const findPublishedEvent = vi.fn(async (eventId: string) =>
    publishedEventIds.includes(eventId) ? { id: eventId } : null,
  )
  const writeReaction = vi.fn(async (userId: string, eventId: string, reaction: Reaction | null) => {
    const key = `${userId}:${eventId}`
    const before = rows.get(key) ?? null
    if (reaction) rows.set(key, reaction)
    else rows.delete(key)
    const delta = counterDeltas(before, reaction)
    const current = counts.get(eventId) ?? { going: 0, interested: 0 }
    const next = { going: current.going + delta.going, interested: current.interested + delta.interested }
    counts.set(eventId, next)
    return { goingCount: next.going, interestedCount: next.interested }
  })
  const store: ReactionsStore = { findPublishedEvent, writeReaction }
  const rowsFor = (eventId: string) => [...rows.keys()].filter((key) => key.endsWith(`:${eventId}`)).length
  const countsFor = (eventId: string) => counts.get(eventId) ?? { going: 0, interested: 0 }
  return { store, writeReaction, findPublishedEvent, rowsFor, countsFor }
}

describe('setReaction', () => {
  it('keeps one row per user and event after repeated calls', async () => {
    const { store, rowsFor } = memoryStore(['e1'])
    await setReaction(alice, 'e1', 'going', store)
    await setReaction(alice, 'e1', 'going', store)
    await setReaction(alice, 'e1', 'interested', store)
    expect(rowsFor('e1')).toBe(1)
  })

  it('replaces the previous value when the reaction changes', async () => {
    const { store, countsFor } = memoryStore(['e1'])
    await setReaction(alice, 'e1', 'going', store)
    const counts = await setReaction(alice, 'e1', 'interested', store)
    expect(counts).toEqual({ goingCount: 0, interestedCount: 1 })
    expect(countsFor('e1')).toEqual({ going: 0, interested: 1 })
  })

  it('removes the reaction when given null', async () => {
    const { store, rowsFor, countsFor } = memoryStore(['e1'])
    await setReaction(alice, 'e1', 'going', store)
    const counts = await setReaction(alice, 'e1', null, store)
    expect(counts).toEqual({ goingCount: 0, interestedCount: 0 })
    expect(rowsFor('e1')).toBe(0)
    expect(countsFor('e1')).toEqual({ going: 0, interested: 0 })
  })

  it('moves the counters by the old-to-new delta and leaves not_for_me counters unchanged', async () => {
    const { store } = memoryStore(['e1'])
    expect(await setReaction(alice, 'e1', 'going', store)).toEqual({ goingCount: 1, interestedCount: 0 })
    expect(await setReaction(bob, 'e1', 'going', store)).toEqual({ goingCount: 2, interestedCount: 0 })
    expect(await setReaction(alice, 'e1', 'interested', store)).toEqual({ goingCount: 1, interestedCount: 1 })
    // A first not_for_me from a new user changes no counter.
    expect(await setReaction(carol, 'e1', 'not_for_me', store)).toEqual({ goingCount: 1, interestedCount: 1 })
    // Bob's going reaction is replaced by not_for_me, so going drops by one.
    expect(await setReaction(bob, 'e1', 'not_for_me', store)).toEqual({ goingCount: 0, interestedCount: 1 })
  })

  it('rejects an event that is not published and writes nothing', async () => {
    const { store, writeReaction, findPublishedEvent } = memoryStore(['e1'])
    await expect(setReaction(alice, 'hidden-event', 'going', store)).rejects.toBeInstanceOf(EventNotFoundError)
    expect(findPublishedEvent).toHaveBeenCalledWith('hidden-event')
    expect(writeReaction).not.toHaveBeenCalled()
  })
})

describe('counterDeltas', () => {
  it('is zero for a first not_for_me or a clear of not_for_me', () => {
    expect(counterDeltas(null, 'not_for_me')).toEqual({ going: 0, interested: 0 })
    expect(counterDeltas('not_for_me', null)).toEqual({ going: 0, interested: 0 })
  })

  it('moves exactly one counter when switching between going and interested', () => {
    expect(counterDeltas('going', 'interested')).toEqual({ going: -1, interested: 1 })
    expect(counterDeltas('interested', 'going')).toEqual({ going: 1, interested: -1 })
  })
})
