import type { RateLimitRule } from './limiter'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

// Limits are fixed in code. Each window is counted from its first hit.
export const SIGNUP_LIMIT = { limit: 5, windowMs: HOUR }
export const LOGIN_IP_LIMIT = { limit: 10, windowMs: 15 * MINUTE }
export const LOGIN_EMAIL_LIMIT = { limit: 10, windowMs: 15 * MINUTE }
export const REACTION_USER_LIMIT = { limit: 30, windowMs: MINUTE }
export const REACTION_IP_LIMIT = { limit: 120, windowMs: MINUTE }

export function signupRules(ip: string): RateLimitRule[] {
  return [{ key: `signup:ip:${ip}`, ...SIGNUP_LIMIT }]
}

// The email is normalized the same way the login form does, so case and spaces cannot dodge the limit.
export function loginRules(ip: string, email: string): RateLimitRule[] {
  return [
    { key: `login:ip:${ip}`, ...LOGIN_IP_LIMIT },
    { key: `login:email:${email.trim().toLowerCase()}`, ...LOGIN_EMAIL_LIMIT },
  ]
}

export function reactionRules(userId: string, ip: string): RateLimitRule[] {
  return [
    { key: `reaction:user:${userId}`, ...REACTION_USER_LIMIT },
    { key: `reaction:ip:${ip}`, ...REACTION_IP_LIMIT },
  ]
}
