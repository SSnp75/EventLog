import { describe, expect, it } from 'vitest'
import { clientIpFrom, UNKNOWN_CLIENT_IP } from '@/lib/ratelimit/client-ip'

// A lookup over lowercase header names, the way Headers.get behaves.
function headersFrom(values: Record<string, string>) {
  return (name: string) => values[name] ?? null
}

describe('clientIpFrom', () => {
  it('uses the rightmost X-Forwarded-For entry, the one the trusted proxy appended', () => {
    expect(clientIpFrom(headersFrom({ 'x-forwarded-for': 'spoofed-1.1.1.1, 203.0.113.9' }))).toBe('203.0.113.9')
  })

  it('ignores blank entries and surrounding spaces', () => {
    expect(clientIpFrom(headersFrom({ 'x-forwarded-for': ' 198.51.100.4 , ' }))).toBe('198.51.100.4')
  })

  it('falls back to X-Real-IP when X-Forwarded-For is absent or empty', () => {
    expect(clientIpFrom(headersFrom({ 'x-real-ip': '192.0.2.7' }))).toBe('192.0.2.7')
    expect(clientIpFrom(headersFrom({ 'x-forwarded-for': ' , ', 'x-real-ip': '192.0.2.7' }))).toBe('192.0.2.7')
  })

  it('uses the shared unknown bucket when no proxy header is set', () => {
    expect(clientIpFrom(headersFrom({}))).toBe(UNKNOWN_CLIENT_IP)
    expect(UNKNOWN_CLIENT_IP).toBe('unknown')
  })
})
