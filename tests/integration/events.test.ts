import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { registerUser } from '@/lib/auth/accounts'
import { createEvent } from '@/lib/events/service'
import { findPublishedEventBySlug, postgresEventsStore } from '@/lib/events/store'
import { loadGeneralListing } from '@/lib/listing'

const sql = getSql()
const runId = Date.now()
// A word that the full-text search treats as one token, unique to this run.
const token = `lkt${runId.toString(36)}`
const emailPrefix = `events-test-${runId}-`

afterAll(async () => {
  await sql`DELETE FROM events WHERE title LIKE ${`%${token}%`}`
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})

describe('events', () => {
  it('publishes a logged event that appears on the first page at once', async () => {
    const author = await registerUser({
      email: `${emailPrefix}host@example.com`,
      password: 'a long enough password',
      displayName: 'Host',
    })
    const startsAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)

    const { slug } = await createEvent(
      author,
      {
        title: `Integration ${token} concert`,
        category: 'music',
        startsAt,
        city: 'Test City',
        venueName: 'Test Hall',
        description: undefined,
        endsAt: undefined,
        address: undefined,
        sourceUrl: undefined,
        imageUrl: undefined,
      },
      postgresEventsStore,
    )

    const page = await loadGeneralListing({ q: token, page: 1 })
    expect(page.events.map((event) => event.slug)).toContain(slug)

    const detail = await findPublishedEventBySlug(slug)
    expect(detail).toMatchObject({ slug, title: `Integration ${token} concert`, city: 'Test City' })
  })

  it('returns no row for a hidden or removed event', async () => {
    const [hidden] = await sql<{ slug: string }[]>`
      INSERT INTO events (slug, title, category, starts_at, city, source, status)
      VALUES (${`hidden-${runId}`}, ${`Hidden ${token}`}, 'tech',
        now() + interval '1 day', 'Test City', 'user', 'hidden')
      RETURNING slug
    `
    const [removed] = await sql<{ slug: string }[]>`
      INSERT INTO events (slug, title, category, starts_at, city, source, status)
      VALUES (${`removed-${runId}`}, ${`Removed ${token}`}, 'tech',
        now() + interval '1 day', 'Test City', 'user', 'removed')
      RETURNING slug
    `

    expect(await findPublishedEventBySlug(hidden.slug)).toBeNull()
    expect(await findPublishedEventBySlug(removed.slug)).toBeNull()

    const page = await loadGeneralListing({ q: token, page: 1 })
    expect(page.events.map((event) => event.slug)).not.toContain(hidden.slug)
    expect(page.events.map((event) => event.slug)).not.toContain(removed.slug)
  })
})
