import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '@/lib/auth/passwords'

describe('password hashing', () => {
  it('round-trips a correct password and stores the scrypt format', async () => {
    const stored = await hashPassword('correct horse battery')
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
    expect(stored).not.toContain('correct horse battery')
    expect(await verifyPassword('correct horse battery', stored)).toBe(true)
  })

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('correct horse battery')
    expect(await verifyPassword('wrong horse battery', stored)).toBe(false)
  })

  it('salts each hash, so equal passwords store different values', async () => {
    const first = await hashPassword('same password here')
    const second = await hashPassword('same password here')
    expect(first).not.toBe(second)
  })

  it('returns false for malformed stored values instead of throwing', async () => {
    expect(await verifyPassword('anything', '')).toBe(false)
    expect(await verifyPassword('anything', 'plain-text-password')).toBe(false)
    expect(await verifyPassword('anything', 'scrypt$16384$8$1$!!$!!')).toBe(false)
    expect(await verifyPassword('anything', 'scrypt$x$8$1$AAAA$AAAA')).toBe(false)
    expect(await verifyPassword('anything', 'bcrypt$16384$8$1$AAAA$AAAA')).toBe(false)
  })
})
