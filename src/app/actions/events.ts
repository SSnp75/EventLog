'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { ForbiddenError } from '@/lib/auth/guards'
import { getCurrentUser } from '@/lib/auth/current-user'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { getConfig } from '@/lib/config'
import { EventNotFoundError } from '@/lib/events/errors'
import { parseEventForm } from '@/lib/events/form'
import { createEvent, removeOwnEvent, updateOwnEvent } from '@/lib/events/service'
import { postgresEventsStore } from '@/lib/events/store'
import { fieldErrorsFrom } from '@/lib/form-errors'

export type EventFormState = {
  error: string | null
  values: Record<string, string>
  fieldErrors?: Record<string, string>
}

const NOT_AVAILABLE = 'This event is not available.'

// Expires the listing and the event page. The event page is cached under events:list.
function expireEvent(eventId: string) {
  updateTag(EVENTS_LIST_TAG)
  updateTag(`event:${eventId}`)
}

export async function createEventAction(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/events/new')
  }
  const config = getConfig()
  const { values, result } = parseEventForm(formData, config.EVENTLOG_LOCALITY_TIMEZONE)
  if (!result.success) {
    return {
      error: result.error.issues[0]?.message ?? 'Check the form and try again.',
      values,
      fieldErrors: fieldErrorsFrom(result.error.issues),
    }
  }
  const { slug } = await createEvent(
    actor,
    { ...result.data, city: config.EVENTLOG_LOCALITY_NAME },
    postgresEventsStore,
  )
  // Expire the listing now, so the new event shows on the next request rather than after the 60-second window.
  updateTag(EVENTS_LIST_TAG)
  redirect(`/events/${slug}`)
}

// The server checks ownership on every write. Hiding the edit page for non-owners is only a convenience.
export async function updateEventAction(
  eventId: string,
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login')
  }
  const config = getConfig()
  const { values, result } = parseEventForm(formData, config.EVENTLOG_LOCALITY_TIMEZONE)
  const id = z.uuid().safeParse(eventId)
  if (!id.success) {
    return { error: NOT_AVAILABLE, values }
  }
  if (!result.success) {
    return {
      error: result.error.issues[0]?.message ?? 'Check the form and try again.',
      values,
      fieldErrors: fieldErrorsFrom(result.error.issues),
    }
  }
  let slug: string
  try {
    slug = (
      await updateOwnEvent(
        actor,
        id.data,
        { ...result.data, city: config.EVENTLOG_LOCALITY_NAME },
        postgresEventsStore,
      )
    ).slug
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof EventNotFoundError) {
      return { error: error.message, values }
    }
    throw error
  }
  expireEvent(id.data)
  redirect(`/events/${slug}`)
}

// Soft delete: the row keeps its reactions and reports, and the event leaves the listing.
// Returns an error only when the write is refused.
export async function deleteEventAction(eventId: string): Promise<{ error: string } | null> {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login')
  }
  const id = z.uuid().safeParse(eventId)
  if (!id.success) {
    return { error: NOT_AVAILABLE }
  }
  try {
    await removeOwnEvent(actor, id.data, postgresEventsStore)
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof EventNotFoundError) {
      return { error: error.message }
    }
    throw error
  }
  expireEvent(id.data)
  redirect('/')
}
