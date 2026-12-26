import { describe, expect, it } from 'vitest'
import { buildEventDescription, buildEventMetadata } from '@/lib/seo/metadata'
import type { SeoEvent } from '@/lib/seo/event-jsonld'

const baseEvent: SeoEvent = {
  slug: 'jazz-night-ab12cd34',
  title: 'Jazz Night',
  summary: null,
  description: null,
  category: 'music',
  startsAt: '2030-05-01T02:00:00.000Z',
  endsAt: null,
  venueName: null,
  address: null,
  city: 'San Francisco',
  imageUrl: null,
}
const options = { baseUrl: 'https://eventlog.example.com', localityName: 'San Francisco, CA' }

describe('buildEventDescription', () => {
  it('prefers the summary over the description', () => {
    const event = { ...baseEvent, summary: 'Summary text.', description: 'Long description.' }
    expect(buildEventDescription(event, 'San Francisco, CA')).toBe('Summary text.')
  })

  it('truncates the description to the first 160 characters when there is no summary', () => {
    const description = 'a'.repeat(300)
    const result = buildEventDescription({ ...baseEvent, description }, 'San Francisco, CA')
    expect(result).toHaveLength(160)
    expect(result).toBe('a'.repeat(160))
  })

  it('collapses whitespace in the description before truncating', () => {
    const result = buildEventDescription({ ...baseEvent, description: 'One\n\n  two\tthree' }, 'SF')
    expect(result).toBe('One two three')
  })

  it('falls back to a sentence with the category and locality', () => {
    expect(buildEventDescription(baseEvent, 'San Francisco, CA')).toBe(
      'Upcoming music event in San Francisco, CA',
    )
  })
})

describe('buildEventMetadata', () => {
  it('sets the canonical URL to the event path', () => {
    const metadata = buildEventMetadata(baseEvent, options)
    expect(metadata.alternates.canonical).toBe('https://eventlog.example.com/events/jazz-night-ab12cd34')
    expect(metadata.openGraph.url).toBe(metadata.alternates.canonical)
  })

  it('uses the event title and the description in Open Graph', () => {
    const metadata = buildEventMetadata({ ...baseEvent, summary: 'Live jazz.' }, options)
    expect(metadata.title).toBe('Jazz Night')
    expect(metadata.description).toBe('Live jazz.')
    expect(metadata.openGraph).toEqual({
      title: 'Jazz Night',
      description: 'Live jazz.',
      url: 'https://eventlog.example.com/events/jazz-night-ab12cd34',
    })
  })

  it('includes the image in Open Graph when the event has one', () => {
    const metadata = buildEventMetadata({ ...baseEvent, imageUrl: 'https://img.example.com/a.jpg' }, options)
    expect(metadata.openGraph.images).toEqual(['https://img.example.com/a.jpg'])
  })
})
