'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { setReactionAction } from '@/app/actions/reactions'
import type { ReactionCounts } from '@/lib/reactions/service'
import type { Reaction } from '@/lib/ranking/ranking'

type Props = {
  eventId: string
  eventPath: string
  initialCounts: ReactionCounts
}

const OPTIONS: { value: Reaction; label: string }[] = [
  { value: 'going', label: 'Going' },
  { value: 'interested', label: 'Interested' },
  { value: 'not_for_me', label: 'Not for me' },
]

// Shows the three reaction buttons. The user's own reaction comes from /api/me. Counts come from
// the page on first render and from the action result after each change.
export function ReactionBar({ eventId, eventPath, initialCounts }: Props) {
  const router = useRouter()
  const [reaction, setReaction] = useState<Reaction | null>(null)
  const [counts, setCounts] = useState(initialCounts)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    let active = true
    fetch(`/api/me?eventId=${encodeURIComponent(eventId)}`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { reaction?: Reaction | null } | null) => {
        if (active && body && body.reaction !== undefined) {
          setReaction(body.reaction)
        }
      })
      .catch(() => {
        // Without the reaction, every button shows as not chosen. A click still sends the right value.
      })
    return () => {
      active = false
    }
  }, [eventId])

  function choose(value: Reaction) {
    // Clicking the active reaction clears it.
    const next = reaction === value ? null : value
    startTransition(async () => {
      const result = await setReactionAction(eventId, next)
      if (!result.ok) {
        if (result.error === 'auth_required') {
          router.push(`/login?next=${encodeURIComponent(eventPath)}`)
          return
        }
        setMessage(
          result.error === 'not_found'
            ? 'This event is no longer available.'
            : result.error === 'rate_limited'
              ? 'You are reacting too quickly. Wait a minute and try again.'
              : 'Could not save your reaction. Try again.',
        )
        return
      }
      setReaction(next)
      setCounts(result.counts)
      setMessage(null)
    })
  }

  return (
    <section aria-label="Reactions">
      <div role="group" aria-label="Your reaction">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={reaction === option.value}
            disabled={pending}
            onClick={() => choose(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p>
        {counts.goingCount} going · {counts.interestedCount} interested
      </p>
      {message && <p role="alert">{message}</p>}
    </section>
  )
}
