import { describe, expect, it } from 'vitest'
import { makeSlug } from '@/lib/events/slug'
import { createEventSchema, parseLocalDateTime } from '@/lib/events/validation'

const TZ = 'America/Los_Angeles'
const schema = createEventSchema(TZ)

const valid = {
  title: 'Jazz on the pier',
  category: 'music',
  startsAt: '2030-06-01T19:00',
}

describe('createEventSchema', () => {
  it('accepts a minimal valid event', () => {
    const result = schema.safeParse(valid)
    expect(result.success).toBe(true)
  })

  it('rejects a title shorter than 3 characters', () => {
    const result = schema.safeParse({ ...valid, title: 'ab' })
    expect(result.success).toBe(false)
  })

  it('rejects an end time before the start time', () => {
    const result = schema.safeParse({ ...valid, endsAt: '2030-06-01T18:00' })
    expect(result.success).toBe(false)
  })

  it('rejects a non-https source link', () => {
    const result = schema.safeParse({ ...valid, sourceUrl: 'http://example.com/event' })
    expect(result.success).toBe(false)
  })

  it('rejects an unknown category', () => {
    const result = schema.safeParse({ ...valid, category: 'not-a-category' })
    expect(result.success).toBe(false)
  })

  it('reads start and end as local times in the locality zone', () => {
    const result = schema.safeParse({ ...valid, endsAt: '2030-06-01T21:30' })
    expect(result.success).toBe(true)
    if (result.success) {
      // June is PDT (UTC-7), so 19:00 local is 02:00 UTC the next day.
      expect(result.data.startsAt.toISOString()).toBe('2030-06-02T02:00:00.000Z')
      expect(result.data.endsAt?.toISOString()).toBe('2030-06-02T04:30:00.000Z')
    }
  })

  it('treats empty optional fields as absent', () => {
    const result = schema.safeParse({
      ...valid,
      endsAt: '',
      description: '',
      sourceUrl: '',
      imageUrl: '',
      venueName: '',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.endsAt).toBeUndefined()
      expect(result.data.description).toBeUndefined()
      expect(result.data.sourceUrl).toBeUndefined()
    }
  })
})

describe('parseLocalDateTime', () => {
  it('uses winter offset (PST, UTC-8) in January', () => {
    expect(parseLocalDateTime('2030-01-15T10:00', TZ)?.toISOString()).toBe('2030-01-15T18:00:00.000Z')
  })

  it('returns null for impossible dates', () => {
    expect(parseLocalDateTime('2030-02-30T10:00', TZ)).toBeNull()
    expect(parseLocalDateTime('not a date', TZ)).toBeNull()
  })
})

describe('makeSlug', () => {
  it('lowercases, hyphenates, caps the base at 60 characters, and appends the suffix', () => {
    expect(makeSlug('  Jazz & Blues: Night!  ', 'abc12345')).toBe('jazz-blues-night-abc12345')
    const long = makeSlug('word '.repeat(40), 'zz')
    expect(long.endsWith('-zz')).toBe(true)
    expect(long.length).toBeLessThanOrEqual(60 + 3)
  })

  it('falls back to "event" when the title has no ASCII letters', () => {
    expect(makeSlug('音楽', 'q1')).toBe('event-q1')
  })
})
