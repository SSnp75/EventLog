import type { SeoEvent, SeoOptions } from './event-jsonld'

const DESCRIPTION_MAX_LENGTH = 160

// Description order: the stored summary, then the start of the description, then a fixed sentence.
export function buildEventDescription(event: SeoEvent, localityName: string): string {
  if (event.summary?.trim()) {
    return event.summary.trim()
  }
  const plain = event.description?.replace(/\s+/g, ' ').trim()
  if (plain) {
    return plain.slice(0, DESCRIPTION_MAX_LENGTH)
  }
  return `Upcoming ${event.category} event in ${localityName}`
}

// The layout title template appends " · EventLog", so the title here is the event title alone.
export function buildEventMetadata(event: SeoEvent, { baseUrl, localityName }: SeoOptions) {
  const canonical = `${baseUrl}/events/${event.slug}`
  const description = buildEventDescription(event, localityName)
  return {
    title: event.title,
    description,
    alternates: { canonical },
    openGraph: {
      title: event.title,
      description,
      url: canonical,
      ...(event.imageUrl ? { images: [event.imageUrl] } : {}),
    },
  }
}
