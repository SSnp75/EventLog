import { createHash, randomBytes } from 'node:crypto'

export const SESSION_COOKIE_NAME = 'eventlog_session'
export const SESSION_TTL_DAYS = 30

// 32 random bytes, base64url. Only the hash is stored in the database.
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
