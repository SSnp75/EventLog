import { describe, expect, it, vi } from 'vitest'
import { EventNotFoundError } from '@/lib/reactions/service'
import {
  InvalidStatusChangeError,
  nextStatusFor,
  reportEvent,
  shouldAutoHide,
  type AdminAction,
  type EventStatus,
  type ModerationStore,
  type ReportReason,
} from '@/lib/moderation/service'
import type { User } from '@/lib/auth/types'
const reporter: User = { id: 'alice', email: 'alice@example.com', displayName: 'Alice' }
const bob: User = { id: 'bob', email: 'bob@example.com', displayName: 'Bob' }
const carol: User = { id: 'carol', email: 'carol@example.com', displayName: 'Carol' }
// In-memory store with the same rules as the Postgres store: one report per (event, user),
// hidden at the threshold, and only published events accept reports.
function memoryStore(statuses: Record<string, EventStatus>) {
  const reports = new Map<string, ReportReason>()
  const recordReport = vi.fn(
    async ({
      userId,
      eventId,
      reason,
      autoHideThreshold,
    }: {
      userId: string
      eventId: string
      reason: ReportReason
      autoHideThreshold: number
    }) => {
      if (statuses[eventId] !== 'published') {
        throw new EventNotFoundError()
      }
      const key = `${eventId}:${userId}`
      if (!reports.has(key)) {
        reports.set(key, reason)
      }
      const count = [...reports.keys()].filter((k) => k.startsWith(`${eventId}:`)).length
      statuses[eventId] = shouldAutoHide(count, autoHideThreshold) ? 'hidden' : 'published'
      return statuses[eventId]
    },
  )
  const applyAdminAction = vi.fn(async (eventId: string, action: AdminAction) => {
    statuses[eventId] = nextStatusFor(action, statuses[eventId])
    return statuses[eventId]
  })
  const store: ModerationStore = { recordReport, applyAdminAction }
  const reportCount = (eventId: string) =>
    [...reports.keys()].filter((k) => k.startsWith(`${eventId}:`)).length
  return { store, recordReport, applyAdminAction, reportCount }
}
describe('shouldAutoHide', () => {
  it('is false at 2 reports and true at 3 when the threshold is 3', () => {
    expect(shouldAutoHide(2, 3)).toBe(false)
    expect(shouldAutoHide(3, 3)).toBe(true)
  })
})
describe('reportEvent', () => {
  it('hides a published event once the threshold of distinct reporters is reached', async () => {
    const statuses: Record<string, EventStatus> = { e1: 'published' }
    const { store } = memoryStore(statuses)
    expect(await reportEvent(reporter, 'e1', 'spam', store, 3)).toBe('published')
    expect(await reportEvent(bob, 'e1', 'spam', store, 3)).toBe('published')
    expect(await reportEvent(carol, 'e1', 'wrong', store, 3)).toBe('hidden')
  })
  it('counts a repeat report from one user once', async () => {
    const statuses: Record<string, EventStatus> = { e1: 'published' }
    const { store, reportCount } = memoryStore(statuses)
    await reportEvent(reporter, 'e1', 'spam', store, 3)
    await reportEvent(reporter, 'e1', 'spam', store, 3)
    expect(await reportEvent(reporter, 'e1', 'spam', store, 3)).toBe('published')
    expect(reportCount('e1')).toBe(1)
    expect(statuses.e1).toBe('published')
  })
  it('rejects a removed event and leaves its status unchanged', async () => {
    const statuses: Record<string, EventStatus> = { e1: 'removed' }
    const { store, reportCount } = memoryStore(statuses)
    await expect(reportEvent(reporter, 'e1', 'spam', store, 3)).rejects.toBeInstanceOf(EventNotFoundError)
    expect(statuses.e1).toBe('removed')
    expect(reportCount('e1')).toBe(0)
  })
  it('throws AuthRequiredError for a null actor and never touches the store', async () => {
    const statuses: Record<string, EventStatus> = { e1: 'published' }
    const { store, recordReport } = memoryStore(statuses)
    await expect(reportEvent(null, 'e1', 'spam', store, 3)).rejects.toMatchObject({
      name: 'AuthRequiredError',
    })
    expect(recordReport).not.toHaveBeenCalled()
  })
})
describe('nextStatusFor', () => {
  it('hides only a published event', () => {
    expect(nextStatusFor('hide', 'published')).toBe('hidden')
    expect(() => nextStatusFor('hide', 'hidden')).toThrow(InvalidStatusChangeError)
  })
  it('restores only a hidden event to published', () => {
    expect(nextStatusFor('restore', 'hidden')).toBe('published')
    expect(() => nextStatusFor('restore', 'removed')).toThrow(InvalidStatusChangeError)
    expect(() => nextStatusFor('restore', 'published')).toThrow(InvalidStatusChangeError)
  })
  it('removes from any status', () => {
    expect(nextStatusFor('remove', 'published')).toBe('removed')
    expect(nextStatusFor('remove', 'hidden')).toBe('removed')
  })
})
