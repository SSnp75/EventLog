import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { registerUser } from '@/lib/auth/accounts'
import { adminSetStatus, reportEvent } from '@/lib/moderation/service'
import { postgresModerationStore } from '@/lib/moderation/store'
const sql = getSql()
const runId = Date.now()
const emailPrefix = `moderation-test-${runId}-`
const slugPrefix = `moderation-test-${runId}-`
const password = 'a long enough password'
const adminEmail = `${emailPrefix}admin@example.com`
afterAll(async () => {
  await sql`DELETE FROM events WHERE slug LIKE ${`${slugPrefix}%`}`
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})
async function insertEvent(label: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO events (slug, title, category, starts_at, city, source, status)
    VALUES (${`${slugPrefix}${label}`}, ${`Moderation ${label}`}, 'music',
      now() + interval '2 days', 'Test City', 'user', 'published')
    RETURNING id
  `
  return row.id
}
async function newUser(label: string) {
  return registerUser({ email: `${emailPrefix}${label}@example.com`, password, displayName: label })
}
async function eventState(eventId: string) {
  const [row] = await sql<{ status: string; report_count: number }[]>`
    SELECT status, report_count FROM events WHERE id = ${eventId}
  `
  return row
}
describe('reports against Postgres', () => {
  it('hides a published event once three distinct users report it', async () => {
    const eventId = await insertEvent('three-reporters')
    const reporters = await Promise.all(['a', 'b', 'c'].map((label) => newUser(`three-${label}`)))
    for (const reporter of reporters) {
      await reportEvent(reporter, eventId, 'spam', postgresModerationStore, 3)
    }
    expect(await eventState(eventId)).toEqual({ status: 'hidden', report_count: 3 })
  })
  it('counts the same user three times as one report', async () => {
    const eventId = await insertEvent('same-reporter')
    const reporter = await newUser('same-reporter')
    for (let i = 0; i < 3; i++) {
      await reportEvent(reporter, eventId, 'wrong', postgresModerationStore, 3)
    }
    expect(await eventState(eventId)).toEqual({ status: 'published', report_count: 1 })
  })
})
describe('admin actions against Postgres', () => {
  it('sets an event to removed', async () => {
    const eventId = await insertEvent('admin-remove')
    const admin = await registerUser({ email: adminEmail, password, displayName: 'Admin' })
    await adminSetStatus(admin, eventId, 'remove', postgresModerationStore, [adminEmail])
    expect((await eventState(eventId)).status).toBe('removed')
  })
})
