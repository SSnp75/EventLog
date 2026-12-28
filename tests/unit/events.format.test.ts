import { describe, expect, it } from 'vitest'
import { toLocalInputValue } from '@/lib/events/format'
import { parseLocalDateTime } from '@/lib/events/validation'

const tz = 'America/Los_Angeles'

describe('toLocalInputValue', () => {
  it('shows standard-time wall clock in the locality zone', () => {
    // January is PST (UTC-8): 18:30 UTC is 10:30 local.
    expect(toLocalInputValue('2030-01-15T18:30:00.000Z', tz)).toBe('2030-01-15T10:30')
  })

  it('shows daylight-time wall clock in the locality zone', () => {
    // July is PDT (UTC-7): 01:00 UTC on July 4 is 18:00 on July 3.
    expect(toLocalInputValue('2030-07-04T01:00:00.000Z', tz)).toBe('2030-07-03T18:00')
  })

  it.each(['2030-01-15T18:30:00.000Z', '2030-07-04T01:00:00.000Z'])(
    'round-trips %s through parseLocalDateTime',
    (instant) => {
      const text = toLocalInputValue(instant, tz)
      expect(parseLocalDateTime(text, tz)?.toISOString()).toBe(new Date(instant).toISOString())
    },
  )
})
