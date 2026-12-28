import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { registerUser } from '@/lib/auth/accounts'
import { ForbiddenError } from '@/lib/auth/guards'
import { EventNotFoundError } from '@/lib/events/errors'
import { createEvent, removeOwnEvent, updateOwnEvent } from '@/lib/events/service'
import {
  findEditableEventBySlug,
  findOwnershipById,
  findPublishedEventBySlug,
  postgresEventsStore,
} from '@/lib/events/store'
import { setReaction } from '@/lib/reactions/service'
import { postgresReactionsStore } from '@/lib/reactions/store'

const sql = getSql()
const runId = Date.now()
const emailPrefix = `ownership-test-${runId}-`
const titlePrefix = `Ownership ${runId}`
const password = 'a long enough password'

afterAll(async () => {
  await sql`DELETE FROM events WHERE title LIKE ${`${titlePrefix}%`}`
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})

function newUser(label: string) {
  return registerUser({ email: `${emailPrefix}${label}@example.com`, password, displayName: label })
}

function futureStart() {
  return new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
}

function editedFields(title: string) {
  return {
    title,
    description: 'Edited description',
    category: 'tech' as const,
    startsAt: futureStart(),
    endsAt: undefined,
    venueName: 'New Hall',
    address: undefined,
    city: 'Test City',
    sourceUrl: undefined,
    imageUrl: undefined,
  }
}

async function idOf(slug: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`SELECT id FROM events WHERE slug = ${slug}`
  return row.id
}

async function insertRawEvent(label: string, fields: { source: 'user' | 'agent'; authorId: string; status: 'published' | 'hidden' }) {
  const [row] = await sql<{ id: string; slug: string }[]>`
    INSERT INTO events (slug, title, category, starts_at, city, source, external_id, author_id, status)
    VALUES (${`ownership-${runId}-${label}`}, ${`${titlePrefix} ${label}`}, 'music',
      now() + interval '2 days', 'Test City', ${fields.source},
      ${fields.source === 'agent' ? `ics:ownership-${runId}-${label}` : null},
      ${fields.authorId}, ${fields.status})
    RETURNING id, slug
  `
  return row
}

describe('owner edits and deletes', () => {
  it('lets the owner change the event and keeps its slug', async () => {
    const owner = await newUser('owner')
    const { slug } = await createEvent(
      owner,
      {
        title: `${titlePrefix} original`,
        category: 'music',
        startsAt: futureStart(),
        city: 'Test City',
        venueName: 'Old Hall',
        description: undefined,
        endsAt: undefined,
        address: undefined,
        sourceUrl: undefined,
        imageUrl: undefined,
      },
      postgresEventsStore,
    )
    const id = await idOf(slug)

    await expect(updateOwnEvent(owner, id, editedFields(`${titlePrefix} edited`), postgresEventsStore)).resolves.toEqual({
      slug,
    })

    const row = await findEditableEventBySlug(slug)
    expect(row).toMatchObject({
      slug,
      title: `${titlePrefix} edited`,
      description: 'Edited description',
      venueName: 'New Hall',
      status: 'published',
    })
  })

  it('refuses a non-owner and leaves the row unchanged', async () => {
    const owner = await newUser('owner-refused')
    const stranger = await newUser('stranger')
    const { slug } = await createEvent(
      owner,
      {
        title: `${titlePrefix} guarded`,
        category: 'music',
        startsAt: futureStart(),
        city: 'Test City',
        venueName: undefined,
        description: undefined,
        endsAt: undefined,
        address: undefined,
        sourceUrl: undefined,
        imageUrl: undefined,
      },
      postgresEventsStore,
    )
    const id = await idOf(slug)

    await expect(
      updateOwnEvent(stranger, id, editedFields(`${titlePrefix} hijacked`), postgresEventsStore),
    ).rejects.toBeInstanceOf(ForbiddenError)
    await expect(removeOwnEvent(stranger, id, postgresEventsStore)).rejects.toBeInstanceOf(ForbiddenError)

    const row = await findEditableEventBySlug(slug)
    expect(row).toMatchObject({ title: `${titlePrefix} guarded`, status: 'published' })
  })

  it('refuses an admin account that did not author the event', async () => {
    const owner = await newUser('owner-admin-case')
    const admin = await newUser('admin-not-author')
    const row = await insertRawEvent('admin-case', { source: 'user', authorId: owner.id, status: 'published' })

    await expect(
      updateOwnEvent(admin, row.id, editedFields(`${titlePrefix} admin edit`), postgresEventsStore),
    ).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('refuses the author of an agent-sourced event', async () => {
    const owner = await newUser('owner-agent-case')
    const row = await insertRawEvent('agent-case', { source: 'agent', authorId: owner.id, status: 'published' })

    await expect(
      updateOwnEvent(owner, row.id, editedFields(`${titlePrefix} agent edit`), postgresEventsStore),
    ).rejects.toBeInstanceOf(ForbiddenError)
    await expect(removeOwnEvent(owner, row.id, postgresEventsStore)).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('reports a hidden event of the owner as not found', async () => {
    const owner = await newUser('owner-hidden-case')
    const row = await insertRawEvent('hidden-case', { source: 'user', authorId: owner.id, status: 'hidden' })

    await expect(
      updateOwnEvent(owner, row.id, editedFields(`${titlePrefix} hidden edit`), postgresEventsStore),
    ).rejects.toBeInstanceOf(EventNotFoundError)
  })

  it('soft-deletes the owner event: it leaves the public page and rejects reactions', async () => {
    const owner = await newUser('owner-delete')
    const { slug } = await createEvent(
      owner,
      {
        title: `${titlePrefix} to delete`,
        category: 'music',
        startsAt: futureStart(),
        city: 'Test City',
        venueName: undefined,
        description: undefined,
        endsAt: undefined,
        address: undefined,
        sourceUrl: undefined,
        imageUrl: undefined,
      },
      postgresEventsStore,
    )
    const id = await idOf(slug)

    await removeOwnEvent(owner, id, postgresEventsStore)

    expect(await findOwnershipById(id)).toMatchObject({ status: 'removed' })
    expect(await findPublishedEventBySlug(slug)).toBeNull()
    await expect(setReaction(owner, id, 'going', postgresReactionsStore)).rejects.toBeInstanceOf(EventNotFoundError)
  })
})
