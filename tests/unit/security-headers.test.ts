import { afterEach, describe, expect, it } from 'vitest'
import nextConfig from '../../next.config'

type Header = { key: string; value: string }

// NODE_ENV is typed read-only, so tests write through a widened view of process.env.
const mutableEnv = process.env as Record<string, string | undefined>

async function rules() {
  return nextConfig.headers!()
}

function headerMap(headers: Header[]): Map<string, string> {
  return new Map(headers.map((header) => [header.key, header.value]))
}

async function securityHeadersFor(nodeEnv: string): Promise<Map<string, string>> {
  const original = mutableEnv.NODE_ENV
  mutableEnv.NODE_ENV = nodeEnv
  try {
    const rule = (await rules()).find((entry) => entry.source === '/:path*')
    return headerMap(rule?.headers ?? [])
  } finally {
    mutableEnv.NODE_ENV = original
  }
}

describe('security headers', () => {
  const originalEnv = mutableEnv.NODE_ENV
  afterEach(() => {
    mutableEnv.NODE_ENV = originalEnv
  })

  it('keeps the listing Cache-Control rule unchanged', async () => {
    const listing = (await rules()).find((rule) => rule.source === '/')
    expect(listing?.headers).toEqual([{ key: 'Cache-Control', value: 'public, s-maxage=60' }])
  })

  it('applies to every path and never sets Cache-Control', async () => {
    const rule = (await rules()).find((entry) => entry.source === '/:path*')
    expect(rule).toBeDefined()
    expect(headerMap(rule!.headers).has('Cache-Control')).toBe(false)
  })

  it('sets the fixed headers to their exact values', async () => {
    const headers = await securityHeadersFor('production')
    expect(headers.get('Strict-Transport-Security')).toBe('max-age=31536000')
    expect(headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(headers.get('X-Frame-Options')).toBe('DENY')
    expect(headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(headers.get('Permissions-Policy')).toBe('camera=(), microphone=(), payment=(), geolocation=(self)')
  })

  it('frames are blocked in the CSP as well as by X-Frame-Options', async () => {
    const csp = (await securityHeadersFor('production')).get('Content-Security-Policy') ?? ''
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("object-src 'none'")
  })

  it('omits unsafe-eval in production', async () => {
    const csp = (await securityHeadersFor('production')).get('Content-Security-Policy') ?? ''
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain("script-src 'self' 'unsafe-inline'")
  })

  it('allows unsafe-eval only in development', async () => {
    const csp = (await securityHeadersFor('development')).get('Content-Security-Policy') ?? ''
    expect(csp).toContain("'unsafe-eval'")
  })

  it('upgrades insecure requests only in production', async () => {
    expect((await securityHeadersFor('production')).get('Content-Security-Policy')).toContain(
      'upgrade-insecure-requests',
    )
    expect((await securityHeadersFor('development')).get('Content-Security-Policy')).not.toContain(
      'upgrade-insecure-requests',
    )
  })

  it('turns off the X-Powered-By header', () => {
    expect(nextConfig.poweredByHeader).toBe(false)
  })
})
