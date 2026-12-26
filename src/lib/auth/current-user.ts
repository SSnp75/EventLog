import { cookies } from 'next/headers'
import { resolveSession, closeSession } from './accounts'
import { SESSION_COOKIE_NAME, SESSION_TTL_DAYS } from './sessions'
import type { User } from './types'

// Reads the session cookie. Called only from routes and actions that need the user,
// never from a shared layout, so public pages stay cacheable.
export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value
  return resolveSession(token)
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies()
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  })
}

export async function endCurrentSession(): Promise<void> {
  const store = await cookies()
  await closeSession(store.get(SESSION_COOKIE_NAME)?.value)
  store.delete(SESSION_COOKIE_NAME)
}
