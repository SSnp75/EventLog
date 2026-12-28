import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createEventAction } from '@/app/actions/events'
import { EventForm } from '@/components/EventForm'
import { getCurrentUser } from '@/lib/auth/current-user'

export const metadata: Metadata = { title: 'Log an event' }

export default async function NewEventPage() {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/events/new')
  }
  return (
    <main>
      <h1>Log an event</h1>
      <p>Your event is published as soon as you submit it.</p>
      <EventForm action={createEventAction} />
    </main>
  )
}
