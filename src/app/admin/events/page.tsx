import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { adminEventFormAction } from '@/app/actions/admin'
import { getCurrentUser } from '@/lib/auth/current-user'
import { requireAdmin } from '@/lib/auth/guards'
import { getConfig } from '@/lib/config'
import { formatEventRange } from '@/lib/events/format'
import { listEventsForAdmin } from '@/lib/moderation/store'

export const metadata: Metadata = {
  title: 'Moderation',
  robots: { index: false, follow: false },
}

// Reads the session cookie, so the page is rendered per request and never cached.
export default async function AdminEventsPage() {
  const actor = await getCurrentUser()
  const { ADMIN_EMAILS, EVENTLOG_LOCALITY_TIMEZONE: timeZone } = getConfig()

  try {
    requireAdmin(actor, ADMIN_EMAILS)
  } catch {
    redirect('/')
  }

  const events = await listEventsForAdmin()

  return (
    <main>
      <h1>Moderation</h1>
      <p>Most reported first. Hidden and removed events are not shown publicly. Hide published events, restore hidden events, or remove any event.</p>
      <div className="table-scroll" role="region" aria-label="Moderation table" tabIndex={0}>
        <table className="stack-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Status</th>
              <th>Reports</th>
              <th>Starts</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td data-label="Title">
                  {event.title} <small>({event.slug})</small>
                </td>
                <td data-label="Status">{event.status}</td>
                <td data-label="Reports">{event.reportCount}</td>
                <td data-label="Starts">{formatEventRange(event.startsAt, null, timeZone)}</td>
                <td data-label="Actions">
                  <form action={adminEventFormAction}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <button name="action" value="hide" disabled={event.status !== 'published'}>
                      Hide
                    </button>{' '}
                    <button name="action" value="restore" disabled={event.status !== 'hidden'}>
                      Restore
                    </button>{' '}
                    <button name="action" value="remove" disabled={event.status === 'removed'}>
                      Remove
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
