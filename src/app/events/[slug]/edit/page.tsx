import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { updateEventAction } from '@/app/actions/events'
import { EventForm } from '@/components/EventForm'
import { getCurrentUser } from '@/lib/auth/current-user'
import { getConfig } from '@/lib/config'
import { toLocalInputValue } from '@/lib/events/format'
import { canOwnerChange } from '@/lib/events/service'
import { findEditableEventBySlug } from '@/lib/events/store'

export const metadata: Metadata = { title: 'Edit event', robots: { index: false, follow: false } }

// Read per request, never cached, because the page depends on who is signed in. Anyone who is not
// the owner gets a 404, the same as for a missing event.
export default async function EditEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const actor = await getCurrentUser()
  if (!actor) {
    redirect(`/login?next=${encodeURIComponent(`/events/${slug}/edit`)}`)
  }
  const event = await findEditableEventBySlug(slug)
  if (!event || !canOwnerChange(event, actor.id).ok) {
    notFound()
  }
  const { EVENTLOG_LOCALITY_TIMEZONE: timeZone } = getConfig()
  const initialValues = {
    title: event.title,
    description: event.description ?? '',
    category: event.category,
    startsAt: toLocalInputValue(event.startsAt, timeZone),
    endsAt: event.endsAt ? toLocalInputValue(event.endsAt, timeZone) : '',
    venueName: event.venueName ?? '',
    address: event.address ?? '',
    sourceUrl: event.sourceUrl ?? '',
    imageUrl: event.imageUrl ?? '',
  }

  return (
    <main>
      <h1>Edit event</h1>
      <EventForm
        action={updateEventAction.bind(null, event.id)}
        initialValues={initialValues}
        submitLabel="Save changes"
      />
    </main>
  )
}
