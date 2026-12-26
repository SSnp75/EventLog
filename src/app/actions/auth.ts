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

export type AuthState = {
  error: string | null
  values: { email?: string; displayName?: string }
}

const GENERIC_LOGIN_ERROR = 'Invalid email or password.'

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === 'string' ? value : ''
}

export async function signupAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { email: field(formData, 'email'), displayName: field(formData, 'displayName') }
  const parsed = signupSchema.safeParse({ ...values, password: field(formData, 'password') })
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message, values }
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
