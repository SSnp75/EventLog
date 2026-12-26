import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import {
  authenticate,
  closeSession,
  EmailTakenError,
  openSession,
  registerUser,
  resolveSession,
} from '@/lib/auth/accounts'
import { hashSessionToken, newSessionToken } from '@/lib/auth/sessions'
import { insertSession } from '@/lib/auth/users-store'

const sql = getSql()
const runId = Date.now()
const emailPrefix = `auth-test-${runId}-`
const password = 'a long enough password'

afterAll(async () => {
  await sql`DELETE FROM users WHERE email LIKE ${`${emailPrefix}%`}`
  await sql.end()
})

describe('accounts', () => {
  it('signs up, stores a hash, and rejects a duplicate email in any case', async () => {
    const user = await registerUser({
      email: `${emailPrefix}signup@example.com`,
      password,
      displayName: 'Signup Tester',
    })
    expect(user.email).toBe(`${emailPrefix}signup@example.com`)

    const [row] = await sql<{ password_hash: string }[]>`
      SELECT password_hash FROM users WHERE id = ${user.id}
    `
    expect(row.password_hash).not.toContain(password)
    expect(row.password_hash.startsWith('scrypt$')).toBe(true)

    await expect(
      registerUser({
        email: `${emailPrefix}SIGNUP@example.com`,
        password,
        displayName: 'Duplicate',
      }),
    ).rejects.toBeInstanceOf(EmailTakenError)
  })

  it('logs in with the right password only', async () => {
    const email = `${emailPrefix}login@example.com`
    const created = await registerUser({ email, password, displayName: 'Login Tester' })

    const user = await authenticate(email, password)
    expect(user?.id).toBe(created.id)
    expect(await authenticate(email, 'the wrong password!')).toBeNull()
    expect(await authenticate(`${emailPrefix}nobody@example.com`, password)).toBeNull()
  })

  it('resolves an open session, stores only its hash, and forgets it after logout', async () => {
    const user = await registerUser({
      email: `${emailPrefix}session@example.com`,
      password,
      displayName: 'Session Tester',
    })
    const session = await openSession(user.id)

    expect(await resolveSession(session.token)).toMatchObject({ id: user.id })

    const [stored] = await sql<{ token_hash: string }[]>`
      SELECT token_hash FROM sessions WHERE user_id = ${user.id}
    `
    expect(stored.token_hash).toBe(hashSessionToken(session.token))
    expect(stored.token_hash).not.toBe(session.token)

    await closeSession(session.token)
    expect(await resolveSession(session.token)).toBeNull()
  })

  it('returns null for an expired session', async () => {
    const user = await registerUser({
      email: `${emailPrefix}expired@example.com`,
      password,
      displayName: 'Expired Tester',
    })
    const token = newSessionToken()
    await insertSession({
      tokenHash: hashSessionToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() - 60_000),
    })
    expect(await resolveSession(token)).toBeNull()
  })
})
