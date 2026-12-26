import { describe, expect, it } from 'vitest'
import { buildEventJsonLd, serializeJsonLd, type SeoEvent } from '@/lib/seo/event-jsonld'

const baseEvent: SeoEvent = {
  slug: 'jazz-night-ab12cd34',
  title: 'Jazz Night',
  summary: 'A relaxed evening of live jazz.',
  description: 'Trio plays standards.',
  category: 'music',
  startsAt: '2030-05-01T02:00:00.000Z',
  endsAt: '2030-05-01T04:00:00.000Z',
  venueName: 'Blue Room',
  address: '12 Main St',
  city: 'San Francisco',
  imageUrl: 'https://img.example.com/jazz.jpg',
}
const options = { baseUrl: 'https://eventlog.example.com', localityName: 'San Francisco, CA' }

describe('buildEventJsonLd', () => {
  it('includes the required Event fields', () => {
    const ld = buildEventJsonLd(baseEvent, options)
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('Event')
    expect(ld.name).toBe('Jazz Night')
    expect(ld.startDate).toBe('2030-05-01T02:00:00.000Z')
    expect(ld.endDate).toBe('2030-05-01T04:00:00.000Z')
    expect(ld.location).toEqual({
      '@type': 'Place',
      name: 'Blue Room',
      address: { '@type': 'PostalAddress', streetAddress: '12 Main St', addressLocality: 'San Francisco' },
    })
    expect(ld.url).toBe('https://eventlog.example.com/events/jazz-night-ab12cd34')
    expect(ld.image).toBe('https://img.example.com/jazz.jpg')
  })

  it('omits endDate when the event has no end', () => {
    const ld = buildEventJsonLd({ ...baseEvent, endsAt: null }, options)
    expect(ld).not.toHaveProperty('endDate')
  })

  it('sets eventStatus to EventScheduled and attendance mode to offline', () => {
    const ld = buildEventJsonLd(baseEvent, options)
    expect(ld.eventStatus).toBe('https://schema.org/EventScheduled')
    expect(ld.eventAttendanceMode).toBe('https://schema.org/OfflineEventAttendanceMode')
  })

  it('uses the locality name as the place name when there is no venue', () => {
    const ld = buildEventJsonLd({ ...baseEvent, venueName: null, address: null }, options)
    expect(ld.location).toEqual({
      '@type': 'Place',
      name: 'San Francisco, CA',
      address: { '@type': 'PostalAddress', addressLocality: 'San Francisco' },
    })
  })

  it('omits image when the event has none', () => {
    const ld = buildEventJsonLd({ ...baseEvent, imageUrl: null }, options)
    expect(ld).not.toHaveProperty('image')
  })
})

describe('serializeJsonLd', () => {
  it('escapes a closing script tag inside a title', () => {
    const ld = buildEventJsonLd({ ...baseEvent, title: 'Bad </script><script>alert(1)</script>' }, options)
    const html = serializeJsonLd(ld)
    expect(html).not.toContain('</script>')
    expect(html).toContain('\\u003c/script>')
    expect(JSON.parse(html).name).toBe('Bad </script><script>alert(1)</script>')
  })

  it('serializes with the Event type written as "@type":"Event"', () => {
    expect(serializeJsonLd(buildEventJsonLd(baseEvent, options))).toContain('"@type":"Event"')
  })
})
