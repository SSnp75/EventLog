import { headers } from 'next/headers'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginAction, signupAction, type AuthState } from '@/app/actions/auth'
import { authenticate, registerUser, openSession } from '@/lib/auth/accounts'
import type { User } from '@/lib/auth/types'

vi.mock('next/headers', () => ({ headers: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/config', () => ({ getConfig: () => ({ ADMIN_EMAILS: [] }) }))
vi.mock('@/lib/auth/accounts', () => ({
  assertSignupAllowed: vi.fn(),
  authenticate: vi.fn(),
  EmailTakenError: class EmailTakenError extends Error {},
  openSession: vi.fn(),
  registerUser: vi.fn(),
}))
vi.mock('@/lib/auth/current-user', () => ({
  setSessionCookie: vi.fn(),
  endCurrentSession: vi.fn(),
  getCurrentUser: vi.fn(),
}))

const initial: AuthState = { error: null, values: {} }
const password = 'a long enough password'
const TOO_MANY_SIGNUPS = 'Too many attempts. Try again in 60 minutes.'

function formFrom(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value)
  }
  return data
}

function fromIp(ip: string) {
  vi.mocked(headers).mockResolvedValue(new Headers({ 'x-forwarded-for': ip }) as never)
}

describe('auth actions rate limits', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    vi.clearAllMocks()
    vi.mocked(openSession).mockResolvedValue({ token: 'token', expiresAt: new Date() })
    vi.mocked(registerUser).mockResolvedValue({ id: 'user-1', email: 'a@example.com', displayName: 'A' } as User)
    vi.mocked(authenticate).mockResolvedValue(null)
  })

  it('refuses the sixth signup from one IP before validating or registering', async () => {
    fromIp('203.0.113.10')
    for (let i = 0; i < 5; i += 1) {
      await signupAction(
        initial,
        formFrom({ email: `person${i}@example.com`, displayName: 'Person', password, next: '/' }),
      )
    }
    expect(registerUser).toHaveBeenCalledTimes(5)
    vi.mocked(registerUser).mockClear()

    const result = await signupAction(
      initial,
      formFrom({ email: 'sixth@example.com', displayName: 'Sixth', password, next: '/' }),
    )

    expect(result).toMatchObject({ error: TOO_MANY_SIGNUPS })
    expect(registerUser).not.toHaveBeenCalled()
  })

  it('refuses the eleventh login for one email from different IPs without checking the password', async () => {
    const email = 'shared-target@example.com'
    for (let i = 0; i < 10; i += 1) {
      fromIp(`198.51.100.${i + 1}`)
      await loginAction(initial, formFrom({ email, password, next: '/' }))
    }
    expect(authenticate).toHaveBeenCalledTimes(10)
    vi.mocked(authenticate).mockClear()

    fromIp('198.51.100.99')
    const result = await loginAction(initial, formFrom({ email, password, next: '/' }))

    expect(result).toMatchObject({ error: 'Too many attempts. Try again in 15 minutes.' })
    expect(authenticate).not.toHaveBeenCalled()
  })
})
