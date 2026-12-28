import { ForbiddenError, requireUser } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
import type { CreateEventInput } from './validation'
import { EventNotFoundError } from './errors'
import { makeSlug, randomSuffix } from './slug'

export type NewEventRow = {
  slug: string
  title: string
  description: string | null
  category: CreateEventInput['category']
  startsAt: Date
  endsAt: Date | null
  venueName: string | null
  address: string | null
  city: string
  sourceUrl: string | null
  imageUrl: string | null
  source: 'user'
  authorId: string
  status: 'published'
}

export interface EventsStore {
  insertEvent(row: NewEventRow): Promise<{ slug: string }>
}

// The columns an owner may change. The slug, source, author, and status stay as they are.
export type OwnedEventFields = Omit<NewEventRow, 'slug' | 'source' | 'authorId' | 'status'>

export type OwnershipRow = {
  source: 'user' | 'agent'
  authorId: string | null
  status: 'published' | 'hidden' | 'removed'
}

export type OwnershipDecision = { ok: true } | { ok: false; reason: 'not_found' | 'forbidden' }

export type OwnedWriteResult =
  | { ok: true; slug: string }
  | { ok: false; reason: 'not_found' | 'forbidden' }

export interface OwnedEventsStore {
  // Locks the event row, applies canOwnerChange, and writes only when the decision allows it.
  updateOwnedEvent(eventId: string, actorId: string, fields: OwnedEventFields): Promise<OwnedWriteResult>
  // Sets status to removed. The row stays in the table.
  removeOwnedEvent(eventId: string, actorId: string): Promise<OwnedWriteResult>
}

// Logging an event publishes it at once. Throws AuthRequiredError before the store is touched
// when there is no signed-in actor.
export async function createEvent(
  actor: User | null,
  input: CreateEventInput & { city: string },
  store: EventsStore,
): Promise<{ slug: string }> {
  const user = requireUser(actor)
  return store.insertEvent({
    slug: makeSlug(input.title, randomSuffix()),
    title: input.title,
    description: input.description ?? null,
    category: input.category,
    startsAt: input.startsAt,
    endsAt: input.endsAt ?? null,
    venueName: input.venueName ?? null,
    address: input.address ?? null,
    city: input.city,
    sourceUrl: input.sourceUrl ?? null,
    imageUrl: input.imageUrl ?? null,
    source: 'user',
    authorId: user.id,
    status: 'published',
  })
}

// Owners may change only their own user-sourced events while they are published. Hidden, removed,
// and missing events look absent. Admins get no extra right here; admin actions live in moderation.
export function canOwnerChange(row: OwnershipRow | null, actorId: string): OwnershipDecision {
  if (!row || row.status !== 'published') {
    return { ok: false, reason: 'not_found' }
  }
  if (row.source !== 'user' || row.authorId === null || row.authorId !== actorId) {
    return { ok: false, reason: 'forbidden' }
  }
  return { ok: true }
}

// Throws AuthRequiredError before the store is touched when there is no actor.
export async function updateOwnEvent(
  actor: User | null,
  eventId: string,
  input: CreateEventInput & { city: string },
  store: OwnedEventsStore,
): Promise<{ slug: string }> {
  const user = requireUser(actor)
  const fields: OwnedEventFields = {
    title: input.title,
    description: input.description ?? null,
    category: input.category,
    startsAt: input.startsAt,
    endsAt: input.endsAt ?? null,
    venueName: input.venueName ?? null,
    address: input.address ?? null,
    city: input.city,
    sourceUrl: input.sourceUrl ?? null,
    imageUrl: input.imageUrl ?? null,
  }
  return unwrapOwnedWrite(await store.updateOwnedEvent(eventId, user.id, fields))
}

// Throws AuthRequiredError before the store is touched when there is no actor.
export async function removeOwnEvent(
  actor: User | null,
  eventId: string,
  store: OwnedEventsStore,
): Promise<void> {
  const user = requireUser(actor)
  unwrapOwnedWrite(await store.removeOwnedEvent(eventId, user.id))
}

function unwrapOwnedWrite(result: OwnedWriteResult): { slug: string } {
  if (result.ok) {
    return { slug: result.slug }
  }
  throw result.reason === 'forbidden' ? new ForbiddenError() : new EventNotFoundError()
}
