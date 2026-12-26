import { z } from 'zod'
import { CATEGORIES } from '@/lib/categories'

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

// Offset in milliseconds of `timeZone` from UTC at the given instant (local minus UTC).
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant))
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const wallClockAsUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  )
  // formatToParts drops milliseconds, so compare against the instant truncated to whole seconds.
  return wallClockAsUtc - Math.floor(instant / 1000) * 1000
}

// Converts a datetime-local value (wall clock, no offset) in the locality time zone to an instant.
// Returns null when the text is not a real date and time.
export function parseLocalDateTime(text: string, timeZone: string): Date | null {
  const match = LOCAL_DATE_TIME.exec(text)
  if (!match) {
    return null
  }
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number)
  const second = match[6] ? Number(match[6]) : 0
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) {
    return null
  }
  const wallClock = Date.UTC(year, month - 1, day, hour, minute, second)
  if (new Date(wallClock).getUTCDate() !== day) {
    return null
  }
  // Correct once for an offset that differs between the guess and the result (DST boundary).
  const firstOffset = zoneOffsetMs(wallClock, timeZone)
  const guess = wallClock - firstOffset
  const secondOffset = zoneOffsetMs(guess, timeZone)
  return new Date(secondOffset === firstOffset ? guess : wallClock - secondOffset)
}

function optionalText(max: number, label: string) {
  return z
    .string()
    .trim()
    .max(max, { error: `${label} must be ${max} characters or fewer.` })
    .optional()
    .transform((value) => value || undefined)
}

function optionalHttpsUrl(label: string) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .pipe(
      z
        .url({ protocol: /^https$/, error: `${label} must be an https:// link.` })
        .max(2000)
        .optional(),
    )
}

// Times are typed in the locality time zone, so the schema needs that zone.
export function createEventSchema(timeZone: string) {
  const localDateTime = (label: string) =>
    z
      .string()
      .trim()
      .transform((value, ctx) => {
        const parsed = parseLocalDateTime(value, timeZone)
        if (!parsed) {
          ctx.addIssue({ code: 'custom', message: `${label} must be a valid date and time.` })
          return z.NEVER
        }
        return parsed
      })

  return z
    .object({
      title: z
        .string()
        .trim()
        .min(3, { error: 'Title must be 3 to 120 characters.' })
        .max(120, { error: 'Title must be 3 to 120 characters.' }),
      description: optionalText(4000, 'Description'),
      category: z.enum(CATEGORIES, { error: 'Choose a category.' }),
      startsAt: localDateTime('Start'),
      endsAt: z
        .string()
        .trim()
        .optional()
        .transform((value) => value || undefined)
        .pipe(localDateTime('End').optional()),
      venueName: optionalText(200, 'Venue name'),
      address: optionalText(200, 'Address'),
      sourceUrl: optionalHttpsUrl('Source link'),
      imageUrl: optionalHttpsUrl('Image link'),
    })
    .superRefine((value, ctx) => {
      if (value.endsAt && value.endsAt.getTime() <= value.startsAt.getTime()) {
        ctx.addIssue({
          code: 'custom',
          path: ['endsAt'],
          message: 'End must be after start.',
        })
      }
    })
}

export type CreateEventInput = z.output<ReturnType<typeof createEventSchema>>
