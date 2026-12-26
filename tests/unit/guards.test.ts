import { describe, expect, it } from 'vitest'
import { AuthRequiredError, ForbiddenError, requireAdmin, requireUser } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'

const alice: User = { id: 'user-1', email: 'Alice@Example.com', displayName: 'Alice' }

describe('requireUser', () => {
  it('throws AuthRequiredError for a missing actor', () => {
    expect(() => requireUser(null)).toThrow(AuthRequiredError)
  })

  it('returns the actor when one is present', () => {
    expect(requireUser(alice)).toBe(alice)
  })
})

describe('requireAdmin', () => {
  it('throws ForbiddenError for a signed-in non-admin', () => {
    expect(() => requireAdmin(alice, ['boss@example.com'])).toThrow(ForbiddenError)
  })

  it('throws AuthRequiredError when nobody is signed in', () => {
    expect(() => requireAdmin(null, ['alice@example.com'])).toThrow(AuthRequiredError)
  })

  it('matches the admin email regardless of case', () => {
    expect(requireAdmin(alice, ['alice@example.com'])).toBe(alice)
    expect(requireAdmin(alice, ['ALICE@EXAMPLE.COM'])).toBe(alice)
  })
})
