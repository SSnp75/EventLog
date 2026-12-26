import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { registerUser } from '@/lib/auth/accounts'
import { AuthRequiredError } from '@/lib/auth/guards'
import { EventNotFoundError, setReaction } from '@/lib/reactions/service'
import { loadUserReaction, postgresReactionsStore } from '@/lib/reactions/store'
import type { Reaction } from '@/lib/ranking/ranking'

const sql = getSql()
const runId = Date.now()
const emailPrefix = `reactions-test-${runId}-`
const slugPrefix = `reactions-test-${runId}-`
const password = 'a long enough password'

afterAll(async () => {
  await sql`DELETE FROM events WHERE slug LIKE ${`${slugPrefix}%`}`
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})

async function insertEvent(label: string, status: 'published' | 'hidden' = 'published'): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO events (slug, title, category, starts_at, city, source, status)
    VALUES (${`${slugPrefix}${label}`}, ${`Reactions ${label}`}, 'music',
      now() + interval '2 days', 'Test City', 'user', ${status})
    RETURNING id
  `
  return row.id
}

async function newUser(label: string) {
  return registerUser({ email: `${emailPrefix}${label}@example.com`, password, displayName: label })
}

async function storedCounters(eventId: string) {
  const [row] = await sql<{ going_count: number; interested_count: number }[]>`
    SELECT going_count, interested_count FROM events WHERE id = ${eventId}
  `
  return { goingCount: row.going_count, interestedCount: row.interested_count }
}

async function rowTotals(eventId: string) {
  const [row] = await sql<{ going: number; interested: number; total: number }[]>`
    SELECT count(*) FILTER (WHERE reaction = 'going')::int AS going,
      count(*) FILTER (WHERE reaction = 'interested')::int AS interested,
      count(*)::int AS total
    FROM reactions WHERE event_id = ${eventId}
  `
  return row
}

describe('reactions table', () => {
  it('rejects a second row for the same user and event at the database level', async () => {
    const user = await newUser('dup')
    const eventId = await insertEvent('dup')
    await sql`INSERT INTO reactions (user_id, event_id, reaction) VALUES (${user.id}, ${eventId}, 'going')`
    await expect(
      sql`INSERT INTO reactions (user_id, event_id, reaction) VALUES (${user.id}, ${eventId}, 'interested')`,
    ).rejects.toMatchObject({ code: '23505' })
  })
})

describe('setReaction against Postgres', () => {
  it('leaves exactly one row after 20 concurrent writes from one user', async () => {
    const user = await newUser('concurrent')
    const eventId = await insertEvent('concurrent')
    const values: Reaction[] = ['going', 'interested', 'not_for_me']
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        setReaction(user, eventId, values[i % values.length], postgresReactionsStore),
      ),
    )
    const rows = await rowTotals(eventId)
    expect(rows.total).toBe(1)
    expect(await storedCounters(eventId)).toEqual({
      goingCount: rows.going,
      interestedCount: rows.interested,
    })
  })

  it('keeps counters equal to the row state when writes race with removals', async () => {
    const user = await newUser('removals')
    const eventId = await insertEvent('removals')
    const values: (Reaction | null)[] = ['going', null, 'interested', null, 'going', 'interested']
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        setReaction(user, eventId, values[i % values.length], postgresReactionsStore),
      ),
    )
    const rows = await rowTotals(eventId)
    expect(rows.total).toBeLessThanOrEqual(1)
    expect(await storedCounters(eventId)).toEqual({
      goingCount: rows.going,
      interestedCount: rows.interested,
    })
  })

  it('moves going to interested by exactly one count each way', async () => {
    const user = await newUser('switch')
    const eventId = await insertEvent('switch')
    await setReaction(user, eventId, 'going', postgresReactionsStore)
    expect(await storedCounters(eventId)).toEqual({ goingCount: 1, interestedCount: 0 })
    await setReaction(user, eventId, 'interested', postgresReactionsStore)
    expect(await storedCounters(eventId)).toEqual({ goingCount: 0, interestedCount: 1 })
    expect(await loadUserReaction(user.id, eventId)).toBe('interested')
  })

  it('writes nothing for a logged-out visitor', async () => {
    const eventId = await insertEvent('logged-out')
    await expect(setReaction(null, eventId, 'going', postgresReactionsStore)).rejects.toBeInstanceOf(
      AuthRequiredError,
    )
    expect((await rowTotals(eventId)).total).toBe(0)
    expect(await storedCounters(eventId)).toEqual({ goingCount: 0, interestedCount: 0 })
  })

  it('writes nothing for an event that is hidden', async () => {
    const user = await newUser('hidden-event')
    const eventId = await insertEvent('hidden-event', 'hidden')
    await expect(setReaction(user, eventId, 'going', postgresReactionsStore)).rejects.toBeInstanceOf(
      EventNotFoundError,
    )
    expect((await rowTotals(eventId)).total).toBe(0)
    expect(await storedCounters(eventId)).toEqual({ goingCount: 0, interestedCount: 0 })
  })
})
