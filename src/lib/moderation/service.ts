import { requireAdmin, requireUser } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
export const REPORT_REASONS = ['spam', 'wrong', 'offensive', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]
export const ADMIN_ACTIONS = ['hide', 'restore', 'remove'] as const
export type AdminAction = (typeof ADMIN_ACTIONS)[number]
export type EventStatus = 'published' | 'hidden' | 'removed'
export class InvalidStatusChangeError extends Error {
  constructor() {
    super('This event cannot be changed that way.')
    this.name = 'InvalidStatusChangeError'
  }
}
export interface ModerationStore {
  // Records one report and returns the event status afterwards. Throws EventNotFoundError when the
  // event is not published.
  recordReport(input: {
    userId: string
    eventId: string
    reason: ReportReason
    autoHideThreshold: number
  }): Promise<EventStatus>
  // Applies one admin action to the current status and returns the new status. Throws
  // EventNotFoundError or InvalidStatusChangeError without writing.
  applyAdminAction(eventId: string, action: AdminAction): Promise<EventStatus>
}
export function shouldAutoHide(reportCount: number, threshold: number): boolean {
  return reportCount >= threshold
}
// The admin rules: hide only from published, restore only from hidden to published, remove from any status.
export function nextStatusFor(action: AdminAction, current: EventStatus): EventStatus {
  if (action === 'remove') {
    return 'removed'
  }
  if (action === 'hide' && current === 'published') {
    return 'hidden'
  }
  if (action === 'restore' && current === 'hidden') {
    return 'published'
  }
  throw new InvalidStatusChangeError()
}
// Throws AuthRequiredError before the store is touched when there is no actor.
export async function reportEvent(
  actor: User | null,
  eventId: string,
  reason: ReportReason,
  store: ModerationStore,
  autoHideThreshold: number,
): Promise<EventStatus> {
  const user = requireUser(actor)
  return store.recordReport({ userId: user.id, eventId, reason, autoHideThreshold })
}
// Throws AuthRequiredError or ForbiddenError before the store is touched.
export async function adminSetStatus(
  actor: User | null,
  eventId: string,
  action: AdminAction,
  store: ModerationStore,
  adminEmails: readonly string[],
): Promise<EventStatus> {
  requireAdmin(actor, adminEmails)
  return store.applyAdminAction(eventId, action)
}
