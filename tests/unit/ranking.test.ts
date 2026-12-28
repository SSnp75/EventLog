import { describe, expect, it } from 'vitest'
import {
  categoryAffinity,
  popularity,
  rankForUser,
  rankGeneral,
  type RankableEvent,
  type UserSignals,
} from '@/lib/ranking/ranking'

const now = new Date('2030-01-01T00:00:00Z')
const day = 24 * 60 * 60 * 1000

function event(id: string, overrides: Partial<RankableEvent> = {}): RankableEvent {
  return {
    id,
    category: 'community',
    startsAt: new Date(now.getTime() + 2 * day),
    goingCount: 0,
    interestedCount: 0,
    ...overrides,
  }
}

const noSignals: UserSignals = { interests: [], reactions: [] }

describe('popularity', () => {
  it('counts going twice and interested once', () => {
    expect(popularity({ goingCount: 3, interestedCount: 4 })).toBe(10)
  })
})

describe('popularity with a source score', () => {
  it('adds five points per unit of sourceScore', () => {
    expect(popularity({ goingCount: 0, interestedCount: 0, sourceScore: 1 })).toBe(5)
    expect(popularity({ goingCount: 0, interestedCount: 0, sourceScore: 0.5 })).toBe(2.5)
  })

  it('adds nothing for a null sourceScore', () => {
    expect(popularity({ goingCount: 3, interestedCount: 4, sourceScore: null })).toBe(10)
  })

  it('ties events with a null source score on reactions, then falls back to the earlier start', () => {
    const later = { ...event('later', { goingCount: 1 }), sourceScore: null, startsAt: new Date(now.getTime() + 5 * day) }
    const sooner = { ...event('sooner', { goingCount: 1 }), sourceScore: null, startsAt: new Date(now.getTime() + 1 * day) }
    expect(rankGeneral([later, sooner], now).map((e) => e.id)).toEqual(['sooner', 'later'])
  })
  it('ranks a higher source score above a lower one with no reactions', () => {
    const high = { ...event('high'), sourceScore: 0.9 }
    const low = { ...event('low'), sourceScore: 0.1 }
    expect(rankGeneral([low, high], now).map((e) => e.id)).toEqual(['high', 'low'])
  })
})

describe('rankGeneral', () => {
  it('orders by popularity, most popular first', () => {
    const ids = rankGeneral(
      [event('low', { interestedCount: 1 }), event('high', { goingCount: 5 }), event('mid', { goingCount: 1 })],
      now,
    ).map((e) => e.id)
    expect(ids).toEqual(['high', 'mid', 'low'])
  })

  it('excludes events that started before now', () => {
    const past = event('past', { goingCount: 99, startsAt: new Date(now.getTime() - 1) })
    const upcoming = event('upcoming')
    expect(rankGeneral([past, upcoming], now).map((e) => e.id)).toEqual(['upcoming'])
  })

  it('breaks ties by earlier start, then smaller id', () => {
    const later = event('a', { startsAt: new Date(now.getTime() + 5 * day) })
    const earlierB = event('b', { startsAt: new Date(now.getTime() + 1 * day) })
    const earlierA = event('a2', { startsAt: new Date(now.getTime() + 1 * day) })
    expect(rankGeneral([later, earlierB, earlierA], now).map((e) => e.id)).toEqual(['a2', 'b', 'a'])
  })

  it('does not reorder the input array', () => {
    const input = [event('x', { goingCount: 1 }), event('y', { goingCount: 2 })]
    rankGeneral(input, now)
    expect(input.map((e) => e.id)).toEqual(['x', 'y'])
  })
})

describe('rankForUser', () => {
  it('moves an event in a chosen category above a more popular event in another category', () => {
    const music = event('music', { category: 'music' })
    const tech = event('tech', { category: 'tech', goingCount: 5 })
    expect(rankForUser([music, tech], noSignals, now).map((e) => e.id)).toEqual(['tech', 'music'])
    const withInterest: UserSignals = { interests: ['music'], reactions: [] }
    expect(rankForUser([music, tech], withInterest, now).map((e) => e.id)).toEqual(['music', 'tech'])
  })

  it('removes events the user marked not_for_me', () => {
    const hidden = event('hidden', { goingCount: 9 })
    const shown = event('shown')
    const signals: UserSignals = {
      interests: [],
      reactions: [{ eventId: 'hidden', category: 'community', reaction: 'not_for_me' }],
    }
    expect(rankForUser([hidden, shown], signals, now).map((e) => e.id)).toEqual(['shown'])
  })

  it('gives a user with no signals the same order as rankGeneral', () => {
    const events = [
      event('c', { goingCount: 1 }),
      event('a', { interestedCount: 2, startsAt: new Date(now.getTime() + 3 * day) }),
      event('b', { interestedCount: 2, startsAt: new Date(now.getTime() + 1 * day) }),
      event('d', { goingCount: 4, category: 'music' }),
      event('e', { category: 'sports' }),
    ]
    expect(rankForUser(events, noSignals, now).map((e) => e.id)).toEqual(
      rankGeneral(events, now).map((e) => e.id),
    )
  })

  it('excludes events that started before now', () => {
    const past = event('past', { goingCount: 9, startsAt: new Date(now.getTime() - 1) })
    expect(rankForUser([past], { interests: ['community'], reactions: [] }, now)).toEqual([])
  })

  it('breaks personal ties by earlier start, then smaller id', () => {
    const later = event('a', { startsAt: new Date(now.getTime() + 5 * day) })
    const earlierB = event('b', { startsAt: new Date(now.getTime() + 1 * day) })
    const earlierA = event('a2', { startsAt: new Date(now.getTime() + 1 * day) })
    expect(rankForUser([later, earlierB, earlierA], noSignals, now).map((e) => e.id)).toEqual(['a2', 'b', 'a'])
  })
})

describe('categoryAffinity', () => {
  it('sums reaction weights per category', () => {
    const affinity = categoryAffinity({
      reactions: [
        { eventId: '1', category: 'music', reaction: 'going' },
        { eventId: '2', category: 'music', reaction: 'interested' },
        { eventId: '3', category: 'tech', reaction: 'not_for_me' },
      ],
    })
    expect(affinity.get('music')).toBe(3)
    expect(affinity.get('tech')).toBe(-2)
  })

  it('clamps a positive sum at +6', () => {
    const reactions = Array.from({ length: 5 }, (_, i) => ({
      eventId: String(i),
      category: 'music',
      reaction: 'going' as const,
    }))
    expect(categoryAffinity({ reactions }).get('music')).toBe(6)
  })

  it('clamps a negative sum at -6', () => {
    const reactions = Array.from({ length: 5 }, (_, i) => ({
      eventId: String(i),
      category: 'music',
      reaction: 'not_for_me' as const,
    }))
    expect(categoryAffinity({ reactions }).get('music')).toBe(-6)
  })
})
