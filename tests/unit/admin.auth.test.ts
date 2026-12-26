import { describe, expect, it, vi } from 'vitest'
import { AuthRequiredError, ForbiddenError } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'
import {
  adminSetStatus,
  InvalidStatusChangeError,
  nextStatusFor,
  type AdminAction,
  type EventStatus,
  type ModerationStore,
} from '@/lib/moderation/service'
const ADMIN_EMAILS = ['admin@example.com']
const admin: User = { id: 'admin-1', email: 'Admin@Example.com', displayName: 'Admin' }
const member: User = { id: 'member-1', email: 'member@example.com', displayName: 'Member' }
function fakeStore(status: EventStatus) {
  let current = status
  const applyAdminAction = vi.fn(async (_eventId: string, action: AdminAction) => {
    current = nextStatusFor(action, current)
    return current
  })
  const store: ModerationStore = {
    recordReport: vi.fn(async () => current),
    applyAdminAction,
  }
  return { store, applyAdminAction, status: () => current }
}
describe('adminSetStatus without an admin', () => {
  it.each(['hide', 'restore', 'remove'] as const)(
    'throws AuthRequiredError for %s with no actor and never touches the store',
    async (action) => {
      const { store, applyAdminAction } = fakeStore('hidden')
      await expect(adminSetStatus(null, 'event-1', action, store, ADMIN_EMAILS)).rejects.toBeInstanceOf(
        AuthRequiredError,
      )
      expect(applyAdminAction).not.toHaveBeenCalled()
    },
  )
  it.each(['hide', 'restore', 'remove'] as const)(
    'throws ForbiddenError for %s from a signed-in non-admin and never touches the store',
    async (action) => {
      const { store, applyAdminAction, status } = fakeStore('hidden')
      await expect(adminSetStatus(member, 'event-1', action, store, ADMIN_EMAILS)).rejects.toBeInstanceOf(
        ForbiddenError,
      )
      expect(applyAdminAction).not.toHaveBeenCalled()
      expect(status()).toBe('hidden')
    },
  )
})
describe('adminSetStatus for an admin', () => {
  it('matches the admin email ignoring case and applies the action', async () => {
    const { store, applyAdminAction } = fakeStore('published')
    expect(await adminSetStatus(admin, 'event-1', 'hide', store, ADMIN_EMAILS)).toBe('hidden')
    expect(applyAdminAction).toHaveBeenCalledWith('event-1', 'hide')
  })
  it('rejects restore from removed and leaves the status removed', async () => {
    const { store, status } = fakeStore('removed')
    await expect(adminSetStatus(admin, 'event-1', 'restore', store, ADMIN_EMAILS)).rejects.toBeInstanceOf(
      InvalidStatusChangeError,
    )
    expect(status()).toBe('removed')
  })
})
