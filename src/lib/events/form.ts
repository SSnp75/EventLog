import { createEventSchema } from './validation'

// Field names of the event form. Shared by create and edit.
export const EVENT_FORM_FIELDS = [
  'title',
  'description',
  'category',
  'startsAt',
  'endsAt',
  'venueName',
  'address',
  'sourceUrl',
  'imageUrl',
] as const

// Returns the raw text of every field, so the form can show what the user typed after an error.
export function parseEventForm(formData: FormData, timeZone: string) {
  const values: Record<string, string> = {}
  for (const name of EVENT_FORM_FIELDS) {
    const value = formData.get(name)
    values[name] = typeof value === 'string' ? value : ''
  }
  return { values, result: createEventSchema(timeZone).safeParse(values) }
}
