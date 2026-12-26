import { describe, expect, it } from 'vitest'
import { assertSignupAllowed, EmailTakenError } from '@/lib/auth/accounts'
import { ForbiddenError, requireAdmin } from '@/lib/auth/guards'
import type { User } from '@/lib/auth/types'

const ADMIN_EMAILS = ['owner@example.com']

describe('assertSignupAllowed', () => {
  it('refuses self-service signup for an ADMIN_EMAILS address, in any case', () => {
    expect(() => assertSignupAllowed('owner@example.com', ADMIN_EMAILS)).toThrow(EmailTakenError)
    expect(() => assertSignupAllowed('Owner@Example.com', ADMIN_EMAILS)).toThrow(EmailTakenError)
  })

  it('allows an address that is not in ADMIN_EMAILS', () => {
    expect(() => assertSignupAllowed('visitor@example.com', ADMIN_EMAILS)).not.toThrow()
  })

  it('gives an account created by an allowed signup no admin rights', () => {
    assertSignupAllowed('visitor@example.com', ADMIN_EMAILS)
    const visitor: User = { id: 'user-2', email: 'visitor@example.com', displayName: 'Visitor' }
    expect(() => requireAdmin(visitor, ADMIN_EMAILS)).toThrow(ForbiddenError)
  })
})
