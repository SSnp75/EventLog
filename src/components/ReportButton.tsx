'use client'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { reportEventAction } from '@/app/actions/moderation'
import { REPORT_REASONS, type ReportReason } from '@/lib/moderation/service'
const REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam',
  wrong: 'Wrong details',
  offensive: 'Offensive',
  other: 'Other',
}
type Props = {
  eventId: string
  eventPath: string
}
// Lets a visitor report an event. A logged-out click goes to login without writing anything.
export function ReportButton({ eventId, eventPath }: Props) {
  const router = useRouter()
  const [reason, setReason] = useState<ReportReason>('spam')
  const [reported, setReported] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  function submit() {
    startTransition(async () => {
      const result = await reportEventAction(eventId, reason)
      if (!result.ok) {
        if (result.error === 'auth_required') {
          router.push(`/login?next=${encodeURIComponent(eventPath)}`)
          return
        }
        setMessage(
          result.error === 'not_found'
            ? 'This event is no longer available.'
            : 'Could not send the report. Try again.',
        )
        return
      }
      setReported(true)
      setMessage(null)
    })
  }
  return (
    <section aria-label="Report this event">
      {reported ? (
        <p role="status">Thanks, reported</p>
      ) : (
        <div>
          <label>
            Report this event{' '}
            <select
              value={reason}
              disabled={pending}
              onChange={(event) => setReason(event.target.value as ReportReason)}
            >
              {REPORT_REASONS.map((value) => (
                <option key={value} value={value}>
                  {REASON_LABELS[value]}
                </option>
              ))}
            </select>
          </label>{' '}
          <button type="button" disabled={pending} onClick={submit}>
            Report
          </button>
        </div>
      )}
      {message && <p role="alert">{message}</p>}
    </section>
  )
}
