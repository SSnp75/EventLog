'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { deleteEventAction } from '@/app/actions/events'

type Props = {
  eventId: string
  slug: string
}

// Shows Edit and Delete only to the event's owner. The event page is cached, so this asks /api/me
// per visitor. The server enforces both actions regardless of what this component shows.
export function OwnerControls({ eventId, slug }: Props) {
  const [canManage, setCanManage] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    let active = true
    fetch(`/api/me?eventId=${encodeURIComponent(eventId)}`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { canManage?: boolean } | null) => {
        if (active && body?.canManage === true) {
          setCanManage(true)
        }
      })
      .catch(() => {
        // Without the check, the owner controls stay hidden.
      })
    return () => {
      active = false
    }
  }, [eventId])

  if (!canManage) {
    return null
  }

  function remove() {
    if (!window.confirm('Delete this event? It will leave the listing.')) {
      return
    }
    startTransition(async () => {
      const result = await deleteEventAction(eventId)
      if (result) {
        setMessage(result.error)
      }
    })
  }

  return (
    <section aria-label="Event owner controls">
      <p>
        <Link href={`/events/${slug}/edit`}>Edit event</Link>{' '}
        <button type="button" onClick={remove} disabled={pending}>
          Delete event
        </button>
      </p>
      {message && <p role="alert">{message}</p>}
    </section>
  )
}
