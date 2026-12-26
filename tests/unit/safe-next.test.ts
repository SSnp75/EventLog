import { describe, expect, it } from 'vitest'
import { safeNextPath } from '@/lib/auth/safe-next'

describe('safeNextPath', () => {
  it('keeps same-site paths', () => {
    expect(safeNextPath('/events/new')).toBe('/events/new')
    expect(safeNextPath('/for-you?x=1')).toBe('/for-you?x=1')
  })

  it('falls back for other hosts, protocol-relative paths, and missing values', () => {
    expect(safeNextPath('https://evil.example')).toBe('/')
    expect(safeNextPath('//evil.example')).toBe('/')
    expect(safeNextPath('/\\evil.example')).toBe('/')
    expect(safeNextPath(undefined)).toBe('/')
    expect(safeNextPath(['/a'])).toBe('/')
    expect(safeNextPath('/a\r\nSet-Cookie: x')).toBe('/')
    expect(safeNextPath('/\t/evil.example')).toBe('/')
    expect(safeNextPath('/\n/evil.example')).toBe('/')
  })
})
