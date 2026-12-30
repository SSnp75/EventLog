import { describe, expect, it } from 'vitest'
import { fieldErrorsFrom } from '@/lib/form-errors'

describe('fieldErrorsFrom', () => {
  it('keeps one message per field', () => {
    expect(
      fieldErrorsFrom([
        { path: ['email'], message: 'Enter a valid email address.' },
        { path: ['password'], message: 'Password must be at least 10 characters.' },
      ]),
    ).toEqual({
      email: 'Enter a valid email address.',
      password: 'Password must be at least 10 characters.',
    })
  })

  it('keeps the first message when a field has several issues', () => {
    expect(
      fieldErrorsFrom([
        { path: ['password'], message: 'first' },
        { path: ['password'], message: 'second' },
      ]),
    ).toEqual({ password: 'first' })
  })

  it('ignores issues with an empty path', () => {
    expect(fieldErrorsFrom([{ path: [], message: 'Check the form.' }])).toEqual({})
  })

  it('ignores issues whose first path key is a number', () => {
    expect(fieldErrorsFrom([{ path: [0], message: 'Item problem.' }])).toEqual({})
  })
})
