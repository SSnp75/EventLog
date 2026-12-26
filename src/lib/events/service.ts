import { requireUser } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
import type { CreateEventInput } from './validation'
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
