'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/current-user'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { getConfig } from '@/lib/config'
import { createEvent } from '@/lib/events/service'
import { postgresEventsStore } from '@/lib/events/store'
import { createEventSchema } from '@/lib/events/validation'

export type EventFormState = {
  error: string | null
  values: Record<string, string>
}

const FIELD_NAMES = [
  'title',
  'description',
  'category',
  'startsAt',
  'endsAt',
  'venueName',
  'address',
  'sourceUrl',
  'imageUrl',
] as const

export async function createEventAction(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/events/new')
  }

  const values: Record<string, string> = {}
  for (const name of FIELD_NAMES) {
    const value = formData.get(name)
    values[name] = typeof value === 'string' ? value : ''
  }

  const config = getConfig()
  const parsed = createEventSchema(config.EVENTLOG_LOCALITY_TIMEZONE).safeParse(values)
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the form and try again.', values }
  }

  const { slug } = await createEvent(
    actor,
    { ...parsed.data, city: config.EVENTLOG_LOCALITY_NAME },
    postgresEventsStore,
  )
  // Expire the listing now, so the new event shows on the next request rather than after the 60-second window.
  updateTag(EVENTS_LIST_TAG)
  redirect(`/events/${slug}`)
}
