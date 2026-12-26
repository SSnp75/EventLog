import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { registerUser } from '@/lib/auth/accounts'
import { loadFeedCandidates, loadUserSignals } from '@/lib/feed'
import { rankForUser, rankGeneral } from '@/lib/ranking/ranking'
import { setReaction } from '@/lib/reactions/service'
import { postgresReactionsStore } from '@/lib/reactions/store'

const sql = getSql()
const runId = Date.now()
const emailPrefix = `feed-test-${runId}-`
const slugPrefix = `feed-test-${runId}-`
const password = 'a long enough password'

afterAll(async () => {
  await sql`DELETE FROM events WHERE slug LIKE ${`${slugPrefix}%`}`
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})

async function insertEvent(opts: {
  label: string
  category: string
  daysAhead: number
  goingCount?: number
  status?: 'published' | 'hidden'
}): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO events (slug, title, category, starts_at, city, source, status, going_count)
    VALUES (${`${slugPrefix}${opts.label}`}, ${`Feed ${opts.label}`}, ${opts.category},
      now() + make_interval(days => ${opts.daysAhead}), 'Test City', 'user',
      ${opts.status ?? 'published'}, ${opts.goingCount ?? 0})
    RETURNING id
  `
  return row.id
}

describe('personal feed', () => {
  it('ranks a matching interest first, drops not_for_me, and limits the window', async () => {
    const now = new Date()
    const user = await registerUser({
      email: `${emailPrefix}personal@example.com`,
      password,
      displayName: 'Personal',
    })
    await sql`INSERT INTO user_interests (user_id, category) VALUES (${user.id}, 'music')`

    const musicId = await insertEvent({ label: 'music', category: 'music', daysAhead: 3 })
    const techId = await insertEvent({ label: 'tech', category: 'tech', daysAhead: 4, goingCount: 5 })
    // Another category, so its not_for_me does not lower the music affinity under test.
    const dislikedId = await insertEvent({ label: 'disliked', category: 'comedy', daysAhead: 5, goingCount: 9 })
    const hiddenId = await insertEvent({ label: 'hidden', category: 'music', daysAhead: 2, status: 'hidden' })
    const farId = await insertEvent({ label: 'far', category: 'music', daysAhead: 40 })
    await setReaction(user, dislikedId, 'not_for_me', postgresReactionsStore)

    const candidates = await loadFeedCandidates(now)
    const candidateIds = candidates.map((event) => event.id)
    expect(candidateIds).not.toContain(hiddenId)
    expect(candidateIds).not.toContain(farId)

    const signals = await loadUserSignals(user.id)
    expect(signals.interests).toEqual(['music'])
    expect(signals.reactions).toEqual([
      { eventId: dislikedId, category: 'comedy', reaction: 'not_for_me' },
    ])

    const ranked = rankForUser(candidates, signals, now).map((event) => event.id)
    expect(ranked).not.toContain(dislikedId)
    const seeded = ranked.filter((id) => [musicId, techId].includes(id))
    expect(seeded).toEqual([musicId, techId])
  })

  it('gives a user with no interests and no reactions the general order', async () => {
    const now = new Date()
    const user = await registerUser({
      email: `${emailPrefix}fresh@example.com`,
      password,
      displayName: 'Fresh',
    })
    await insertEvent({ label: 'fresh-popular', category: 'arts', daysAhead: 6, goingCount: 3 })
    await insertEvent({ label: 'fresh-quiet', category: 'sports', daysAhead: 7 })

    const candidates = await loadFeedCandidates(now)
    const signals = await loadUserSignals(user.id)
    expect(signals).toEqual({ interests: [], reactions: [] })
    expect(rankForUser(candidates, signals, now).map((event) => event.id)).toEqual(
      rankGeneral(candidates, now).map((event) => event.id),
    )
  })
})
