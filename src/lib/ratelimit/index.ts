import { createMemoryRateLimitStore } from './limiter'

// The one place to change when the app runs on several servers. Each process has its own memory,
// so a limit applies per process until this becomes a shared store. docs/deployment.md has the steps.
export const rateLimitStore = createMemoryRateLimitStore()

export { checkRateLimits, type RateLimitDecision, type RateLimitStore } from './limiter'
export { loginRules, reactionRules, signupRules } from './policy'
export { requestClientIp } from './client-ip'
