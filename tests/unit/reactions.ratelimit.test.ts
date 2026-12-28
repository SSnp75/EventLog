import { headers } from 'next/headers'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setReactionAction } from '@/app/actions/reactions'
import { getCurrentUser } from '@/lib/auth/current-user'
import type { User } from '@/lib/auth/types'
import { postgresReactionsStore } from '@/lib/reactions/store'

vi.mock('next/headers', () => ({ headers: vi.fn() }))
vi.mock('next/cache', () => ({ updateTag: vi.fn() }))
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/reactions/store', () => ({
  postgresReactionsStore: { findPublishedEvent: vi.fn(), writeReaction: vi.fn() },
}))

const eventId = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f'

describe('setReactionAction rate limit', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    vi.clearAllMocks()
  })

  it('returns rate_limited on the thirty-first reaction within a minute from one user', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 'reaction-limit-user' } as User)
    vi.mocked(headers).mockResolvedValue(new Headers({ 'x-forwarded-for': '192.0.2.77' }) as never)
    vi.mocked(postgresReactionsStore.findPublishedEvent).mockResolvedValue({ id: eventId })
    vi.mocked(postgresReactionsStore.writeReaction).mockResolvedValue({ goingCount: 1, interestedCount: 0 })

    for (let i = 0; i < 30; i += 1) {
      expect(await setReactionAction(eventId, 'going')).toMatchObject({ ok: true })
    }
    vi.mocked(postgresReactionsStore.writeReaction).mockClear()

    const blocked = await setReactionAction(eventId, 'going')

    expect(blocked).toEqual({ ok: false, error: 'rate_limited' })
    expect(postgresReactionsStore.writeReaction).not.toHaveBeenCalled()
  })
})
