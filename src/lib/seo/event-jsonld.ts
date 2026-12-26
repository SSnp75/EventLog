// Fields of a published event that the SEO helpers read.
export type SeoEvent = {
  slug: string
  title: string
  summary: string | null
  description: string | null
  category: string
  startsAt: string
  endsAt: string | null
  venueName: string | null
  address: string | null
  city: string
  imageUrl: string | null
}

export type SeoOptions = { baseUrl: string; localityName: string }

// schema.org Event for one event. Offers are omitted because the data has no prices.
export function buildEventJsonLd(event: SeoEvent, { baseUrl, localityName }: SeoOptions) {
  const description = event.summary || event.description
  const address: Record<string, string> = { '@type': 'PostalAddress', addressLocality: event.city }
  if (event.address) {
    address.streetAddress = event.address
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    ...(description ? { description } : {}),
    startDate: event.startsAt,
    ...(event.endsAt ? { endDate: event.endsAt } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: event.venueName || localityName,
      address,
    },
    ...(event.imageUrl ? { image: event.imageUrl } : {}),
    url: `${baseUrl}/events/${event.slug}`,
  }
}

// Serializes JSON for a <script type="application/ld+json"> tag. Escaping `<` stops a title
// such as `</script>` from closing the tag early.
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}
