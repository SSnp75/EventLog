'use server'

import { redirect } from 'next/navigation'
import {
  assertSignupAllowed,
  authenticate,
  EmailTakenError,
  openSession,
  registerUser,
} from '@/lib/auth/accounts'
import { endCurrentSession, setSessionCookie } from '@/lib/auth/current-user'
import { safeNextPath } from '@/lib/auth/safe-next'
import { loginSchema, signupSchema } from '@/lib/auth/validation'
import { getConfig } from '@/lib/config'
import { fieldErrorsFrom } from '@/lib/form-errors'
import { checkRateLimits, loginRules, rateLimitStore, requestClientIp, signupRules } from '@/lib/ratelimit'

export type AuthState = {
  error: string | null
  values: { email?: string; displayName?: string }
  fieldErrors?: Record<string, string>
}

const GENERIC_LOGIN_ERROR = 'Invalid email or password.'

function tooManyAttempts(retryAfterSeconds: number): string {
  const minutes = Math.ceil(retryAfterSeconds / 60)
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value : ''
}

export async function signupAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { email: field(formData, 'email'), displayName: field(formData, 'displayName') }
  // Checked before validation and before the password hash, so refused attempts cost little.
  const limit = await checkRateLimits(rateLimitStore, signupRules(await requestClientIp()))
  if (!limit.allowed) {
    return { error: tooManyAttempts(limit.retryAfterSeconds), values }
  }
  const parsed = signupSchema.safeParse({ ...values, password: field(formData, 'password') })
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message, fieldErrors: fieldErrorsFrom(parsed.error.issues), values }
  }
  let userId: string
  try {
    assertSignupAllowed(parsed.data.email, getConfig().ADMIN_EMAILS)
    const user = await registerUser(parsed.data)
    userId = user.id
  } catch (error) {
    if (error instanceof EmailTakenError) {
      return { error: error.message, values }
    }
    throw error
  }
  const session = await openSession(userId)
  await setSessionCookie(session.token)
  redirect(safeNextPath(field(formData, 'next')))
}

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { email: field(formData, 'email') }
  // Counted per IP and per email, before validation and before the password hash.
  const limit = await checkRateLimits(rateLimitStore, loginRules(await requestClientIp(), values.email))
  if (!limit.allowed) {
    return { error: tooManyAttempts(limit.retryAfterSeconds), values }
  }
  const parsed = loginSchema.safeParse({ email: values.email, password: field(formData, 'password') })
  if (!parsed.success) {
    return { error: GENERIC_LOGIN_ERROR, values }
  }
  const user = await authenticate(parsed.data.email, parsed.data.password)
  if (!user) {
    return { error: GENERIC_LOGIN_ERROR, values }
  }
  const session = await openSession(user.id)
  await setSessionCookie(session.token)
  redirect(safeNextPath(field(formData, 'next')))
}

// Does not redirect. The caller updates its own UI and navigates.
export async function logoutAction(): Promise<void> {
  await endCurrentSession()
}
