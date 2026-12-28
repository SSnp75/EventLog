import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Unicode escapes keep the expected characters exact, whatever encoding this file is read with.
const MIDDLE_DOT = '\u00b7'
const MOJIBAKE = '\u00c2'

const place = { id: 'p1', name: 'Seattle', timeZone: 'America/Los_Angeles' }

vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/auth/current-user', () => ({ getCurrentUser: vi.fn(async () => ({ id: 'u1' })) }))
vi.mock('@/lib/config', () => ({ getConfig: () => ({ EVENTLOG_DEFAULT_PLACE: 'seattle' }) }))
vi.mock('@/lib/feed', () => ({
  loadUserSignals: vi.fn(async () => ({ interests: [], reactions: [] })),
}))
vi.mock('@/lib/location/candidates', () => ({ loadPlaceCandidates: vi.fn(async () => []) }))
vi.mock('@/lib/location/scope', () => ({
  rankForPlace: vi.fn(() => [
    {
      id: 'e1',
      slug: 'story-hour',
      title: 'Story Hour',
      scope: 'city',
      category: 'community',
      startsAt: new Date('2030-06-14T17:00:00Z'),
      endsAt: null,
      venueName: null,
      kingCountyLegend: false,
      goingCount: 3,
      interestedCount: 5,
    },
  ]),
}))
vi.mock('@/lib/listing', () => ({ SCOPE_LABELS: { city: 'In Seattle' } }))
vi.mock('@/lib/places/cached', () => ({ getPlaces: vi.fn(async () => [place]) }))
vi.mock('@/lib/places/place', () => ({ resolveDefaultPlace: vi.fn(() => place) }))
vi.mock('@/lib/places/store', () => ({ getHomePlace: vi.fn(async () => place) }))

describe('/for-you stats line', () => {
  let html: string

  beforeEach(async () => {
    const { default: ForYouPage } = await import('@/app/for-you/page')
    const element = await ForYouPage()
    html = renderToStaticMarkup(element)
  })

  it('separates the stats with a middle dot', () => {
    expect(html).toContain(`going ${MIDDLE_DOT} 5 interested`)
    expect(html).toMatch(new RegExp(`<p>[^<]+ ${MIDDLE_DOT} 3 going ${MIDDLE_DOT} 5 interested</p>`))
  })

  it('has no mojibake from a double-encoded middle dot', () => {
    expect(html).not.toContain(MOJIBAKE)
  })
})
