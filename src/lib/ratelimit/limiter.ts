// Fixed-window counters. A store records one hit per key and returns the count in the current window.
// Callers depend only on this interface, so a shared store can replace the in-memory one.
export type RateLimitHit = { count: number; resetAt: number }

export interface RateLimitStore {
  hit(key: string, windowMs: number, now: number): Promise<RateLimitHit>
}

export type RateLimitRule = { key: string; limit: number; windowMs: number }

export type RateLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number }

// Above this many tracked keys, the in-memory store drops expired windows before adding more.
const SWEEP_THRESHOLD = 10_000

export function createMemoryRateLimitStore(): RateLimitStore {
  const windows = new Map<string, RateLimitHit>()

  return {
    async hit(key, windowMs, now) {
      if (windows.size >= SWEEP_THRESHOLD) {
        for (const [existingKey, existing] of windows) {
          if (existing.resetAt <= now) {
            windows.delete(existingKey)
          }
        }
      }
      let window = windows.get(key)
      if (!window || window.resetAt <= now) {
        window = { count: 0, resetAt: now + windowMs }
        windows.set(key, window)
      }
      window.count += 1
      return { count: window.count, resetAt: window.resetAt }
    },
  }
}

// Every rule records the hit, even when another rule blocks, so a blocked attempt still counts.
// The request is allowed only when every rule allows it.
export async function checkRateLimits(
  store: RateLimitStore,
  rules: RateLimitRule[],
  now: number = Date.now(),
): Promise<RateLimitDecision> {
  let retryAfterSeconds = 0
  for (const rule of rules) {
    const hit = await store.hit(rule.key, rule.windowMs, now)
    if (hit.count > rule.limit) {
      retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil((hit.resetAt - now) / 1000))
    }
  }
  return retryAfterSeconds > 0 ? { allowed: false, retryAfterSeconds } : { allowed: true }
}
