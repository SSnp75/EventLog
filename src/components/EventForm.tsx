'use client'

import { useActionState } from 'react'
import type { EventFormState } from '@/app/actions/events'
import { CATEGORIES } from '@/lib/categories'
import { formatCategory } from '@/lib/events/format'

type Props = {
  action: (prev: EventFormState, formData: FormData) => Promise<EventFormState>
  initialValues?: Record<string, string>
  submitLabel?: string
}

// Shared by logging and editing. Pass initialValues to prefill the fields.
export function EventForm({ action, initialValues = {}, submitLabel = 'Publish event' }: Props) {
  const [state, formAction, pending] = useActionState(action, { error: null, values: initialValues })
  const value = (name: string) => state.values[name] ?? ''
  const fieldErrors = state.fieldErrors ?? {}
  const hasFieldError = Object.keys(fieldErrors).length > 0
  const invalid = (name: string) => (fieldErrors[name] ? true : undefined)
  const describedBy = (name: string) => (fieldErrors[name] ? `${name}-error` : undefined)
  const errorText = (name: string) =>
    fieldErrors[name] && (
      <span id={`${name}-error`} className="field-error">
        {fieldErrors[name]}
      </span>
    )

  return (
    <form action={formAction}>
      <p>
        <label>
          Title{' '}
          <input
            name="title"
            required
            minLength={3}
            maxLength={120}
            autoComplete="off"
            defaultValue={value('title')}
            aria-invalid={invalid('title')}
            aria-describedby={describedBy('title')}
          />
        </label>
        {errorText('title')}
      </p>
      <p>
        <label>
          Category{' '}
          <select
            name="category"
            required
            defaultValue={value('category')}
            aria-invalid={invalid('category')}
            aria-describedby={describedBy('category')}
          >
            <option value="">Choose one</option>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {formatCategory(category)}
              </option>
            ))}
          </select>
        </label>
        {errorText('category')}
      </p>
      <p>
        <label>
          Starts{' '}
          <input
            type="datetime-local"
            name="startsAt"
            required
            defaultValue={value('startsAt')}
            aria-invalid={invalid('startsAt')}
            aria-describedby={describedBy('startsAt')}
          />
        </label>
        {errorText('startsAt')}
      </p>
      <p>
        <label>
          Ends (optional){' '}
          <input
            type="datetime-local"
            name="endsAt"
            defaultValue={value('endsAt')}
            aria-invalid={invalid('endsAt')}
            aria-describedby={describedBy('endsAt')}
          />
        </label>
        {errorText('endsAt')}
      </p>
      <p>
        <label>
          Venue name{' '}
          <input
            name="venueName"
            maxLength={200}
            autoComplete="organization"
            defaultValue={value('venueName')}
            aria-invalid={invalid('venueName')}
            aria-describedby={describedBy('venueName')}
          />
        </label>
        {errorText('venueName')}
      </p>
      <p>
        <label>
          Address{' '}
          <input
            name="address"
            maxLength={200}
            autoComplete="street-address"
            defaultValue={value('address')}
            aria-invalid={invalid('address')}
            aria-describedby={describedBy('address')}
          />
        </label>
        {errorText('address')}
      </p>
      <p>
        <label>
          Description{' '}
          <textarea
            name="description"
            rows={6}
            maxLength={4000}
            autoComplete="off"
            defaultValue={value('description')}
            aria-invalid={invalid('description')}
            aria-describedby={describedBy('description')}
          />
        </label>
        {errorText('description')}
      </p>
      <p>
        <label>
          Source link (https, optional){' '}
          <input
            type="url"
            name="sourceUrl"
            autoComplete="url"
            defaultValue={value('sourceUrl')}
            aria-invalid={invalid('sourceUrl')}
            aria-describedby={describedBy('sourceUrl')}
          />
        </label>
        {errorText('sourceUrl')}
      </p>
      <p>
        <label>
          Image link (https, optional){' '}
          <input
            type="url"
            name="imageUrl"
            autoComplete="url"
            defaultValue={value('imageUrl')}
            aria-invalid={invalid('imageUrl')}
            aria-describedby={describedBy('imageUrl')}
          />
        </label>
        {errorText('imageUrl')}
      </p>
      {state.error && !hasFieldError && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        {submitLabel}
      </button>
    </form>
  )
}
