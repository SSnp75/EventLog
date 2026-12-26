'use server'
import { updateTag } from 'next/cache'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { AuthRequiredError } from '@/lib/auth/guards'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { getConfig } from '@/lib/config'
import { EventNotFoundError } from '@/lib/reactions/service'
import { REPORT_REASONS, reportEvent } from '@/lib/moderation/service'
import { postgresModerationStore } from '@/lib/moderation/store'
const reportInput = z.object({
  eventId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
})
export type ReportResult =
  | { ok: true }
  | { ok: false; error: 'auth_required' | 'not_found' | 'invalid' }
// Any signed-in user can report an event. Repeat reports from one user count once.
export async function reportEventAction(eventId: string, reason: string): Promise<ReportResult> {
  const parsed = reportInput.safeParse({ eventId, reason })
  if (!parsed.success) {
    return { ok: false, error: 'invalid' }
  }
  const actor = await getCurrentUser()
  try {
    await reportEvent(
      actor,
      parsed.data.eventId,
      parsed.data.reason,
      postgresModerationStore,
      getConfig().REPORT_AUTO_HIDE_THRESHOLD,
    )
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return { ok: false, error: 'auth_required' }
    }
    if (error instanceof EventNotFoundError) {
      return { ok: false, error: 'not_found' }
    }
    throw error
  }
  // updateTag expires the cache now, so a report that hides the event takes effect on the next request.
  updateTag(`event:${parsed.data.eventId}`)
  updateTag(EVENTS_LIST_TAG)
  return { ok: true }
}
