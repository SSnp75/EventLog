import { getSql } from '@/db/client'
import type { User } from './types'

export type UserWithPassword = User & { passwordHash: string }

export async function insertUser(input: {
  email: string
  passwordHash: string
  displayName: string
}): Promise<User> {
  const [row] = await getSql()<User[]>`
    INSERT INTO users (email, password_hash, display_name)
    VALUES (${input.email}, ${input.passwordHash}, ${input.displayName})
    RETURNING id, email, display_name AS "displayName"
  `
  return row
}

// Email is unique case-insensitively (index on lower(email)).
export async function findUserWithPasswordByEmail(email: string): Promise<UserWithPassword | null> {
  const [row] = await getSql()<UserWithPassword[]>`
    SELECT id, email, display_name AS "displayName", password_hash AS "passwordHash"
    FROM users
    WHERE lower(email) = lower(${email})
  `
  return row ?? null
}

export async function insertSession(input: {
  tokenHash: string
  userId: string
  expiresAt: Date
}): Promise<void> {
  await getSql()`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${input.tokenHash}, ${input.userId}, ${input.expiresAt})
  `
}

// Expired sessions resolve to no user, even when the row still exists.
export async function findUserBySessionTokenHash(tokenHash: string): Promise<User | null> {
  const [row] = await getSql()<User[]>`
    SELECT u.id, u.email, u.display_name AS "displayName"
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash} AND s.expires_at > now()
  `
  return row ?? null
}

export async function deleteSession(tokenHash: string): Promise<void> {
  await getSql()`DELETE FROM sessions WHERE token_hash = ${tokenHash}`
}
