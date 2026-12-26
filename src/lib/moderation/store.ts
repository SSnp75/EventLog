import { getSql } from '@/db/client'
import { EventNotFoundError } from '@/lib/reactions/service'
import {
  nextStatusFor,
  shouldAutoHide,
  type EventStatus,
  type ModerationStore,
} from './service'
// Admin list cap. The page shows the most-reported events first, so the cap keeps the query bounded.
const ADMIN_LIST_LIMIT = 200
export type AdminEventRow = {
  id: string
  slug: string
  title: string
  status: EventStatus
  reportCount: number
  startsAt: string
}
// Each write locks the event row first, so concurrent reports and admin actions on one event run in order.
export const postgresModerationStore: ModerationStore = {
  recordReport({ userId, eventId, reason, autoHideThreshold }) {
    return getSql().begin(async (tx) => {
      const [event] = await tx<{ status: EventStatus }[]>`
        SELECT status FROM events WHERE id = ${eventId} FOR UPDATE
      `
      if (!event || event.status !== 'published') {
        throw new EventNotFoundError()
      }
      // The primary key (event_id, user_id) makes a repeat report from one user a no-op.
      await tx`
        INSERT INTO event_reports (event_id, user_id, reason)
        VALUES (${eventId}, ${userId}, ${reason})
        ON CONFLICT (event_id, user_id) DO NOTHING
      `
      const [{ count }] = await tx<{ count: number }[]>`
        SELECT count(*)::int AS count FROM event_reports WHERE event_id = ${eventId}
      `
      const status: EventStatus = shouldAutoHide(count, autoHideThreshold) ? 'hidden' : 'published'
      await tx`
        UPDATE events SET report_count = ${count}, status = ${status} WHERE id = ${eventId}
      `
      return status
    })
  },
  applyAdminAction(eventId, action) {
    return getSql().begin(async (tx) => {
      const [event] = await tx<{ status: EventStatus }[]>`
        SELECT status FROM events WHERE id = ${eventId} FOR UPDATE
      `
      if (!event) {
        throw new EventNotFoundError()
      }
      const next = nextStatusFor(action, event.status)
      await tx`
        UPDATE events SET status = ${next}, updated_at = now() WHERE id = ${eventId}
      `
      return next
    })
  },
}
// Every event, most reported first, for the admin page. Includes hidden and removed events.
export async function listEventsForAdmin(): Promise<AdminEventRow[]> {
  const rows = await getSql()<
    {
      id: string
      slug: string
      title: string
      status: EventStatus
      report_count: number
      starts_at: Date
    }[]
  >`
    SELECT id, slug, title, status, report_count, starts_at
    FROM events
    ORDER BY report_count DESC, starts_at ASC
    LIMIT ${ADMIN_LIST_LIMIT}
  `
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    reportCount: row.report_count,
    startsAt: row.starts_at.toISOString(),
  }))
}
