import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/lib/auth/types'
import { setReactionAction } from '@/app/actions/reactions'
import { updateTag } from 'next/cache'
import { getCurrentUser } from '@/lib/auth/current-user'
import { postgresReactionsStore } from '@/lib/reactions/store'
vi.mock('next/cache', () => ({ updateTag: vi.fn() }))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers({ 'x-forwarded-for': '192.0.2.1' })),
}))
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/reactions/store', () => ({
  postgresReactionsStore: { findPublishedEvent: vi.fn(), writeReaction: vi.fn() },
}))
const eventId = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
describe('setReactionAction', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it("returns the acting user's new counts and purges no cache tag", async () => {
    const counts = { goingCount: 4, interestedCount: 9 }
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 'user-1' } as User)
    vi.mocked(postgresReactionsStore.findPublishedEvent).mockResolvedValue({ id: eventId })
    vi.mocked(postgresReactionsStore.writeReaction).mockResolvedValue(counts)
    const result = await setReactionAction(eventId, 'going')
    expect(result).toEqual({ ok: true, counts })
    expect(updateTag).not.toHaveBeenCalled()
  })
  it('returns auth_required with no write and no purge when there is no user', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null)
    const result = await setReactionAction(eventId, 'interested')
    expect(result).toEqual({ ok: false, error: 'auth_required' })
    expect(postgresReactionsStore.writeReaction).not.toHaveBeenCalled()
    expect(updateTag).not.toHaveBeenCalled()
  })
})
