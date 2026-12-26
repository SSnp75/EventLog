'use client'

import { useActionState } from 'react'
import { loginAction, signupAction, type AuthState } from '@/app/actions/auth'

const initialState: AuthState = { error: null, values: {} }

export function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next: string }) {
  const [state, formAction, pending] = useActionState(
    mode === 'login' ? loginAction : signupAction,
    initialState,
  )
  return (
    <form action={formAction}>
      <input type="hidden" name="next" value={next} />
      {mode === 'signup' && (
        <p>
          <label>
            Display name{' '}
            <input
              name="displayName"
              required
              maxLength={40}
              autoComplete="nickname"
              defaultValue={state.values.displayName}
            />
          </label>
        </p>
      )}
      <p>
        <label>
          Email{' '}
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            defaultValue={state.values.email}
          />
        </label>
      </p>
      <p>
        <label>
          Password{' '}
          <input
            type="password"
            name="password"
            required
            minLength={mode === 'signup' ? 10 : undefined}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </label>
      </p>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        {mode === 'login' ? 'Log in' : 'Create account'}
      </button>
    </form>
  )
}
