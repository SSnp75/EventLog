import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/me/route'
import { getCurrentUser } from '@/lib/auth/current-user'
import type { User } from '@/lib/auth/types'
import { findOwnershipById } from '@/lib/events/store'
import { loadUserReaction } from '@/lib/reactions/store'

vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/events/store', () => ({ findOwnershipById: vi.fn() }))
vi.mock('@/lib/reactions/store', () => ({ loadUserReaction: vi.fn() }))

const eventId = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
const author: User = { id: 'author-1', email: 'author@example.com', displayName: 'Author' }
const stranger: User = { id: 'stranger-2', email: 'other@example.com', displayName: 'Other' }

function request(query: string) {
  return new Request(`http://localhost/api/me${query}`)
}

describe('GET /api/me canManage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(loadUserReaction).mockResolvedValue(null)
  })

  it('is true for the author of a published user event', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(author)
    vi.mocked(findOwnershipById).mockResolvedValue({ source: 'user', authorId: author.id, status: 'published' })
    const body = await (await GET(request(`?eventId=${eventId}`))).json()
    expect(body.canManage).toBe(true)
    expect(findOwnershipById).toHaveBeenCalledWith(eventId)
  })

  it('is false for a signed-in user who did not author the event', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(stranger)
    vi.mocked(findOwnershipById).mockResolvedValue({ source: 'user', authorId: author.id, status: 'published' })
    const body = await (await GET(request(`?eventId=${eventId}`))).json()
    expect(body.canManage).toBe(false)
  })

  it('is false for the author of an agent-sourced event', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(author)
    vi.mocked(findOwnershipById).mockResolvedValue({ source: 'agent', authorId: author.id, status: 'published' })
    const body = await (await GET(request(`?eventId=${eventId}`))).json()
    expect(body.canManage).toBe(false)
  })

  it('is absent when no eventId is given', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(author)
    const body = await (await GET(request(''))).json()
    expect(body).not.toHaveProperty('canManage')
    expect(findOwnershipById).not.toHaveBeenCalled()
  })
})
