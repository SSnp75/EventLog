import { describe, expect, it } from 'vitest'
import { checkRateLimits, createMemoryRateLimitStore, type RateLimitRule } from '@/lib/ratelimit/limiter'

const START = 1_000_000
const MINUTE = 60_000

describe('checkRateLimits with the memory store', () => {
  const rule: RateLimitRule = { key: 'k', limit: 3, windowMs: MINUTE }

  it('allows exactly limit hits and blocks the next one with the seconds until reset', async () => {
    const store = createMemoryRateLimitStore()
    for (let i = 0; i < 3; i += 1) {
      expect(await checkRateLimits(store, [rule], START)).toEqual({ allowed: true })
    }
    expect(await checkRateLimits(store, [rule], START)).toEqual({ allowed: false, retryAfterSeconds: 60 })
  })

  it('counts the time left in the window for retryAfterSeconds', async () => {
    const store = createMemoryRateLimitStore()
    for (let i = 0; i < 3; i += 1) {
      await checkRateLimits(store, [rule], START)
    }
    expect(await checkRateLimits(store, [rule], START + 15_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 45,
    })
  })

  it('allows again once windowMs has passed', async () => {
    const store = createMemoryRateLimitStore()
    for (let i = 0; i < 4; i += 1) {
      await checkRateLimits(store, [rule], START)
    }
    expect(await checkRateLimits(store, [rule], START + MINUTE)).toEqual({ allowed: true })
  })

  it('keeps separate keys apart', async () => {
    const store = createMemoryRateLimitStore()
    for (let i = 0; i < 3; i += 1) {
      await checkRateLimits(store, [{ ...rule, key: 'a' }], START)
    }
    expect(await checkRateLimits(store, [{ ...rule, key: 'b' }], START)).toEqual({ allowed: true })
  })

  it('blocks when any rule is over its limit, and every rule still counts the attempt', async () => {
    const store = createMemoryRateLimitStore()
    const a: RateLimitRule = { key: 'a', limit: 1, windowMs: MINUTE }
    const b: RateLimitRule = { key: 'b', limit: 2, windowMs: MINUTE }

    expect(await checkRateLimits(store, [a, b], START)).toEqual({ allowed: true })
    // Rule a is now over its limit, so the attempt is blocked, but rule b still records it.
    expect(await checkRateLimits(store, [a, b], START)).toMatchObject({ allowed: false })
    // Rule b alone now sees its third hit, which proves the blocked attempt was counted.
    expect(await checkRateLimits(store, [b], START)).toMatchObject({ allowed: false })
  })
})
