import { hashPassword, verifyPassword } from './passwords'
import { hashSessionToken, newSessionToken, SESSION_TTL_DAYS } from './sessions'
import {
  deleteSession,
  findUserBySessionTokenHash,
  findUserWithPasswordByEmail,
  insertSession,
  insertUser,
} from './users-store'
import type { User } from './types'

export class EmailTakenError extends Error {
  constructor() {
    super('Could not create the account. Try a different email or log in.')
    this.name = 'EmailTakenError'
  }
}

// Admin rights follow ADMIN_EMAILS without proof of ownership, so self-service signup must not
// create those addresses. The operator creates them with `npm run admin:create`.
export function assertSignupAllowed(email: string, adminEmails: readonly string[]): void {
  if (adminEmails.includes(email.toLowerCase())) {
    throw new EmailTakenError()
  }
}

// Used when no account matches, so a login attempt costs the same scrypt time either way.
let dummyHash: Promise<string> | undefined

export async function registerUser(input: {
  email: string
  password: string
  displayName: string
}): Promise<User> {
  const passwordHash = await hashPassword(input.password)
  try {
    return await insertUser({
      email: input.email.toLowerCase(),
      passwordHash,
      displayName: input.displayName,
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new EmailTakenError()
    }
    throw error
  }
}

export async function authenticate(email: string, password: string): Promise<User | null> {
  const row = await findUserWithPasswordByEmail(email)
  if (!row) {
    dummyHash ??= hashPassword('not-a-real-password')
    await verifyPassword(password, await dummyHash)
    return null
  }
  const ok = await verifyPassword(password, row.passwordHash)
  return ok ? { id: row.id, email: row.email, displayName: row.displayName } : null
}

export async function openSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newSessionToken()
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
  await insertSession({ tokenHash: hashSessionToken(token), userId, expiresAt })
  return { token, expiresAt }
}

export async function resolveSession(token: string | undefined): Promise<User | null> {
  if (!token) {
    return null
  }
  return findUserBySessionTokenHash(hashSessionToken(token))
}

export async function closeSession(token: string | undefined): Promise<void> {
  if (token) {
    await deleteSession(hashSessionToken(token))
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505'
}
