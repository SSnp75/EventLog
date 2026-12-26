import { describe, expect, it } from 'vitest'
import { hashSessionToken, newSessionToken, SESSION_TTL_DAYS } from '@/lib/auth/sessions'

describe('session tokens', () => {
  it('creates a base64url token of 32 random bytes', () => {
    const token = newSessionToken()
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(newSessionToken()).not.toBe(token)
  })

  it('hashes a token to a stable SHA-256 hex digest that differs from the token', () => {
    const token = 'example-token'
    const hash = hashSessionToken(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashSessionToken(token)).toBe(hash)
    expect(hash).not.toBe(token)
  })

  it('keeps a 30 day lifetime', () => {
    expect(SESSION_TTL_DAYS).toBe(30)
  })
})
