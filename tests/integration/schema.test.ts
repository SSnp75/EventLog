import type postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'

const sql = getSql()

afterAll(async () => {
  await sql.end()
})

// Each test runs its inserts in a transaction that is rolled back by the thrown error,
// so the database is left unchanged.
async function insertUserAndEvent(tx: postgres.TransactionSql, suffix: string) {
  const [user] = await tx<{ id: string }[]>`
    INSERT INTO users (email, password_hash, display_name)
    VALUES (${`schema-test-${suffix}@example.com`}, 'x', 'Schema Test')
    RETURNING id
  `
  const [event] = await tx<{ id: string }[]>`
    INSERT INTO events (slug, title, category, starts_at, city, source, external_id)
    VALUES (${`schema-test-${suffix}`}, 'Schema test event', 'music', now() + interval '1 day', 'Test City', 'user', NULL)
    RETURNING id
  `
  return { userId: user.id, eventId: event.id }
}

describe('database schema', () => {
  it('has applied 0001_init.sql', async () => {
    const rows = await sql<{ name: string }[]>`
      SELECT name FROM schema_migrations WHERE name = '0001_init.sql'
    `
    expect(rows).toHaveLength(1)
  })

  it('rejects a second reaction row for the same user and event', async () => {
    await expect(
      sql.begin(async (tx) => {
        const { userId, eventId } = await insertUserAndEvent(tx, `reaction-${Date.now()}`)
        await tx`INSERT INTO reactions (user_id, event_id, reaction) VALUES (${userId}, ${eventId}, 'going')`
        await tx`INSERT INTO reactions (user_id, event_id, reaction) VALUES (${userId}, ${eventId}, 'interested')`
      }),
    ).rejects.toMatchObject({ code: '23505' })
  })

  it('rejects a duplicate (source, external_id) on events', async () => {
    await expect(
      sql.begin(async (tx) => {
        const externalId = `ext-${Date.now()}`
        await tx`
          INSERT INTO events (slug, title, category, starts_at, city, source, external_id)
          VALUES (${`dup-a-${externalId}`}, 'A', 'tech', now(), 'Test City', 'agent', ${externalId})
        `
        await tx`
          INSERT INTO events (slug, title, category, starts_at, city, source, external_id)
          VALUES (${`dup-b-${externalId}`}, 'B', 'tech', now(), 'Test City', 'agent', ${externalId})
        `
      }),
    ).rejects.toMatchObject({ code: '23505' })
  })

  it('rejects an unknown category', async () => {
    await expect(
      sql.begin(async (tx) => {
        await tx`
          INSERT INTO events (slug, title, category, starts_at, city, source)
          VALUES (${`bad-category-${Date.now()}`}, 'Bad', 'not-a-category', now(), 'Test City', 'user')
        `
      }),
    ).rejects.toMatchObject({ code: '23514' })
  })
})
