'use server'
import { updateTag } from 'next/cache'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { AuthRequiredError, ForbiddenError } from '@/lib/auth/guards'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { getConfig } from '@/lib/config'
import {
  ADMIN_ACTIONS,
  adminSetStatus,
  InvalidStatusChangeError,
  type EventStatus,
} from '@/lib/moderation/service'
import { postgresModerationStore } from '@/lib/moderation/store'
import { EventNotFoundError } from '@/lib/reactions/service'
const adminInput = z.object({
  eventId: z.uuid(),
  action: z.enum(ADMIN_ACTIONS),
})
export type AdminEventResult =
  | { ok: true; status: EventStatus }
  | {
      ok: false
      error: 'auth_required' | 'forbidden' | 'not_found' | 'invalid_transition' | 'invalid'
    }
// Hide, restore, or remove one event. Every call checks for an admin before the store is touched.
export async function adminEventAction(eventId: string, action: string): Promise<AdminEventResult> {
  const parsed = adminInput.safeParse({ eventId, action })
  if (!parsed.success) {
    return { ok: false, error: 'invalid' }
  }
  const actor = await getCurrentUser()
  let status: EventStatus
  try {
    status = await adminSetStatus(
      actor,
      parsed.data.eventId,
      parsed.data.action,
      postgresModerationStore,
      getConfig().ADMIN_EMAILS,
    )
  } catch (error) {
    if (error instanceof AuthRequiredError) {
      return { ok: false, error: 'auth_required' }
    }
    if (error instanceof ForbiddenError) {
      return { ok: false, error: 'forbidden' }
    }
    if (error instanceof EventNotFoundError) {
      return { ok: false, error: 'not_found' }
    }
    if (error instanceof InvalidStatusChangeError) {
      return { ok: false, error: 'invalid_transition' }
    }
    throw error
  }
  updateTag(`event:${parsed.data.eventId}`)
  updateTag(EVENTS_LIST_TAG)
  return { ok: true, status }
}
// Form entry point for /admin/events. The page re-renders with the current status, so the result is not shown.
export async function adminEventFormAction(formData: FormData): Promise<void> {
  await adminEventAction(String(formData.get('eventId') ?? ''), String(formData.get('action') ?? ''))
}
