import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

type Policy = {
  PRECACHE_PATHS: string[]
  isPrivatePath: (pathname: string) => boolean
  isPublicHtmlPath: (pathname: string) => boolean
  isStorable: (status: number, redirected: boolean, cacheControl: string | null) => boolean
  classify: (request: {
    method: string
    url: string
    mode: string
    hasRscHeader: boolean
    origin: string
  }) => 'bypass' | 'html' | 'offline-only' | 'static'
}

const ORIGIN = 'https://eventlog.example'
const PRIVATE_NAVIGATIONS = [
  '/api/me',
  '/admin/events',
  '/settings/interests',
  '/settings/location',
  '/login',
  '/signup',
  '/events/new',
  '/events/abc/edit',
  '/for-you',
]

function request(overrides: Partial<Parameters<Policy['classify']>[0]> & { path: string }) {
  const { path: requestPath, ...rest } = overrides
  return { method: 'GET', mode: 'navigate', hasRscHeader: false, origin: ORIGIN, url: ORIGIN + requestPath, ...rest }
}

describe('service worker cache policy', () => {
  let policy: Policy

  beforeAll(() => {
    const source = readFileSync(path.join(process.cwd(), 'public', 'sw-policy.js'), 'utf8')
    new Function(source)()
    policy = (globalThis as unknown as { EventLogCachePolicy: Policy }).EventLogCachePolicy
  })

  afterAll(() => {
    delete (globalThis as unknown as { EventLogCachePolicy?: Policy }).EventLogCachePolicy
  })

  it('never intercepts non-GET requests', () => {
    expect(policy.classify(request({ path: '/', method: 'POST' }))).toBe('bypass')
    expect(policy.classify(request({ path: '/api/me', method: 'POST' }))).toBe('bypass')
    expect(policy.classify(request({ path: '/settings/interests', method: 'POST', mode: 'same-origin' }))).toBe('bypass')
  })

  it('treats private navigations as network-only with no storage', () => {
    for (const path of PRIVATE_NAVIGATIONS) {
      expect(policy.classify(request({ path })), path).toBe('offline-only')
    }
  })

  it('stores only the public HTML pages', () => {
    for (const path of ['/', '/privacy', '/cookies', '/events/jazz-night-ab12cd34']) {
      expect(policy.classify(request({ path })), path).toBe('html')
    }
  })

  it('caches static assets, icons, and the manifest', () => {
    expect(policy.classify(request({ path: '/_next/static/chunks/x.js', mode: 'no-cors' }))).toBe('static')
    expect(policy.classify(request({ path: '/icons/icon-192.png', mode: 'no-cors' }))).toBe('static')
    expect(policy.classify(request({ path: '/manifest.webmanifest', mode: 'cors' }))).toBe('static')
  })

  it('bypasses cross-origin and RSC payload requests', () => {
    expect(policy.classify(request({ path: '/', url: 'https://other.example/' }))).toBe('bypass')
    expect(policy.classify(request({ path: '/', hasRscHeader: true, mode: 'cors' }))).toBe('bypass')
  })

  it('stores only 200 responses without redirects or no-store and private headers', () => {
    expect(policy.isStorable(200, false, null)).toBe(true)
    expect(policy.isStorable(200, false, 'no-store')).toBe(false)
    expect(policy.isStorable(200, false, 'private, max-age=0')).toBe(false)
    expect(policy.isStorable(200, true, null)).toBe(false)
    expect(policy.isStorable(500, false, null)).toBe(false)
  })

  it('precaches no private route', () => {
    for (const precached of policy.PRECACHE_PATHS) {
      expect(policy.isPrivatePath(precached), precached).toBe(false)
    }
  })
})
