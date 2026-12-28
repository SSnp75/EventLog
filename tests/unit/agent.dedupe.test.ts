import { describe, expect, it } from 'vitest'
import {
  isDuplicate,
  normalizeTitle,
  planIngest,
  type DedupeCandidate,
  type ExistingAgentEvent,
} from '@/agent/dedupe'

const START = new Date('2030-06-14T02:30:00Z')
const MINUTE = 60 * 1000
const BANDSHELL = { latitude: 37.7694, longitude: -122.4602 }

function candidate(overrides: Partial<DedupeCandidate> = {}): DedupeCandidate {
  return {
    provider: 'ticketmaster',
    externalId: 'TM-1',
    title: 'Jazz Night at the Park',
    startsAt: START,
    venueName: 'Golden Gate Park Bandshell',
    latitude: null,
    longitude: null,
    ...overrides,
  }
}

function existing(overrides: Partial<ExistingAgentEvent> = {}): ExistingAgentEvent {
  return { id: 'row-1', ...candidate(), ...overrides }
}

describe('normalizeTitle', () => {
  it('ignores case, punctuation and accents', () => {
    expect(normalizeTitle('Café  Olé!!')).toBe('cafe ole')
    expect(normalizeTitle('JAZZ Night: at the park!')).toBe('jazz night at the park')
    expect(normalizeTitle('  --  ')).toBe('')
  })
})

describe('isDuplicate', () => {
  it('matches the same title, a 10 minute start gap and the same venue', () => {
    const later = candidate({ provider: 'ics', startsAt: new Date(START.getTime() + 10 * MINUTE) })
    expect(isDuplicate(candidate(), later)).toBe(true)
  })

  it('treats starts exactly 30 minutes apart as duplicates', () => {
    const later = candidate({ provider: 'ics', startsAt: new Date(START.getTime() + 30 * MINUTE) })
    expect(isDuplicate(candidate(), later)).toBe(true)
  })
  it('rejects starts 30 minutes and one millisecond apart', () => {
    const later = candidate({ provider: 'ics', startsAt: new Date(START.getTime() + 30 * MINUTE + 1) })
    expect(isDuplicate(candidate(), later)).toBe(false)
  })
  it('ignores case and punctuation in titles', () => {
    const a = candidate({ provider: 'ics', title: 'jazz night at the park!', venueName: 'Golden Gate Park Bandshell' })
    const b = candidate({ title: 'JAZZ NIGHT: AT THE PARK' })
    expect(isDuplicate(a, b)).toBe(true)
  })
  it('rejects a pair with different titles', () => {
    const other = candidate({ provider: 'ics', title: 'Jazz Night at the Park Encore' })
    expect(isDuplicate(candidate(), other)).toBe(false)
  })
  it('rejects a start 31 minutes apart', () => {
    const later = candidate({ startsAt: new Date(START.getTime() + 31 * MINUTE) })
    expect(isDuplicate(candidate(), later)).toBe(false)
  })

  it('rejects different venue names when there are no coordinates', () => {
    expect(isDuplicate(candidate(), candidate({ venueName: 'Other Hall' }))).toBe(false)
  })

  it('matches different venue names when the coordinates are within 0.2 km', () => {
    const a = candidate({ ...BANDSHELL })
    const b = candidate({
      venueName: 'Other Hall',
      latitude: BANDSHELL.latitude + 0.0015,
      longitude: BANDSHELL.longitude,
    })
    expect(isDuplicate(a, b)).toBe(true)
  })

  it('rejects different venue names when the coordinates are 0.5 km apart', () => {
    const a = candidate({ ...BANDSHELL })
    const b = candidate({
      venueName: 'Other Hall',
      latitude: BANDSHELL.latitude + 0.005,
      longitude: BANDSHELL.longitude,
    })
    expect(isDuplicate(a, b)).toBe(false)
  })

  it('rejects a pair where one venue is missing', () => {
    expect(isDuplicate(candidate(), candidate({ venueName: null }))).toBe(false)
  })
})

describe('planIngest', () => {
  it('keeps the Ticketmaster copy and records the ICS copy as also listed', () => {
    const tm = candidate()
    const ics = candidate({
      provider: 'ics',
      externalId: 'ics-uid-1',
      startsAt: new Date(START.getTime() + 10 * MINUTE),
    })
    const plan = planIngest([tm, ics], [])
    expect(plan.inserts).toEqual([{ candidate: tm, alsoListedBy: ['ics'] }])
    expect(plan.alsoListedAdds).toEqual([])
  })

  it('blocks re-adding an event that an existing hidden row already covers', () => {
    const hidden = existing({ id: 'hidden-row', provider: 'ticketmaster', externalId: 'TM-9' })
    const ics = candidate({ provider: 'ics', externalId: 'ics-uid-2' })
    const plan = planIngest([ics], [hidden])
    expect(plan.inserts).toEqual([])
    expect(plan.alsoListedAdds).toEqual([{ id: 'hidden-row', provider: 'ics' }])
  })

  it('treats an exact external id on an existing row as an update', () => {
    const row = existing({ id: 'row-7', externalId: 'TM-1' })
    const tm = candidate({ title: 'Jazz Night, renamed' })
    const plan = planIngest([tm], [row])
    expect(plan.inserts).toEqual([{ candidate: tm, alsoListedBy: [] }])
    expect(plan.alsoListedAdds).toEqual([])
  })

  it('keeps a repeated external id in the batch once', () => {
    const first = candidate({ externalId: 'TM-2' })
    const second = candidate({ externalId: 'TM-2', title: 'Jazz Night at the Park (repeat)' })
    const plan = planIngest([first, second], [])
    expect(plan.inserts).toEqual([{ candidate: first, alsoListedBy: [] }])
  })

  it('does not record a provider that matches the winner', () => {
    const first = candidate({ externalId: 'TM-3' })
    const second = candidate({ externalId: 'TM-4' })
    const plan = planIngest([first, second], [])
    expect(plan.inserts).toEqual([{ candidate: first, alsoListedBy: [] }])
    expect(plan.alsoListedAdds).toEqual([])
  })
  it('keeps the first of two iCal copies of one event and inserts only that one', () => {
    const feedA = candidate({ provider: 'ics', externalId: 'jazz-a', startsAt: START })
    const feedB = candidate({
      provider: 'ics',
      externalId: 'jazz-b',
      title: 'jazz night at the park!',
      startsAt: new Date(START.getTime() + 5 * MINUTE),
    })
    const plan = planIngest([feedA, feedB], [])
    expect(plan.inserts).toEqual([{ candidate: feedA, alsoListedBy: [] }])
    expect(plan.alsoListedAdds).toEqual([])
  })
})
