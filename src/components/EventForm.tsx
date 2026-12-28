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

  return (
    <form action={formAction}>
      <p>
        <label>
          Title{' '}
          <input name="title" required minLength={3} maxLength={120} defaultValue={value('title')} />
        </label>
      </p>
      <p>
        <label>
          Category{' '}
          <select name="category" required defaultValue={value('category')}>
            <option value="">Choose one</option>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {formatCategory(category)}
              </option>
            ))}
          </select>
        </label>
      </p>
      <p>
        <label>
          Starts{' '}
          <input type="datetime-local" name="startsAt" required defaultValue={value('startsAt')} />
        </label>
      </p>
      <p>
        <label>
          Ends (optional){' '}
          <input type="datetime-local" name="endsAt" defaultValue={value('endsAt')} />
        </label>
      </p>
      <p>
        <label>
          Venue name{' '}
          <input name="venueName" maxLength={200} defaultValue={value('venueName')} />
        </label>
      </p>
      <p>
        <label>
          Address <input name="address" maxLength={200} defaultValue={value('address')} />
        </label>
      </p>
      <p>
        <label>
          Description{' '}
          <textarea name="description" rows={6} maxLength={4000} defaultValue={value('description')} />
        </label>
      </p>
      <p>
        <label>
          Source link (https, optional){' '}
          <input type="url" name="sourceUrl" defaultValue={value('sourceUrl')} />
        </label>
      </p>
      <p>
        <label>
          Image link (https, optional){' '}
          <input type="url" name="imageUrl" defaultValue={value('imageUrl')} />
        </label>
      </p>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        {submitLabel}
      </button>
    </form>
  )
}
