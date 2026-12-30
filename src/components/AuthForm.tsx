'use client'

import { useActionState } from 'react'
import { loginAction, signupAction, type AuthState } from '@/app/actions/auth'

const initialState: AuthState = { error: null, values: {} }

export function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next: string }) {
  const [state, formAction, pending] = useActionState(
    mode === 'login' ? loginAction : signupAction,
    initialState,
  )
  const fieldErrors = state.fieldErrors ?? {}
  const hasFieldError = Object.keys(fieldErrors).length > 0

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
              aria-invalid={fieldErrors.displayName ? true : undefined}
              aria-describedby={fieldErrors.displayName ? 'displayName-error' : undefined}
            />
          </label>
          {fieldErrors.displayName && (
            <span id="displayName-error" className="field-error">
              {fieldErrors.displayName}
            </span>
          )}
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
            autoCapitalize="none"
            defaultValue={state.values.email}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={fieldErrors.email ? 'email-error' : undefined}
          />
        </label>
        {fieldErrors.email && (
          <span id="email-error" className="field-error">
            {fieldErrors.email}
          </span>
        )}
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
            aria-invalid={fieldErrors.password ? true : undefined}
            aria-describedby={fieldErrors.password ? 'password-error' : undefined}
          />
        </label>
        {fieldErrors.password && (
          <span id="password-error" className="field-error">
            {fieldErrors.password}
          </span>
        )}
      </p>
      {state.error && !hasFieldError && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        {mode === 'login' ? 'Log in' : 'Create account'}
      </button>
    </form>
  )
}
