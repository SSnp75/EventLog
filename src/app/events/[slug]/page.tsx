import { notFound } from 'next/navigation'
import { getConfig } from '@/lib/config'
import { formatCategory, formatEventRange } from '@/lib/events/format'
import { getPublishedEventBySlug } from '@/lib/events/public'
import { ReactionBar } from '@/components/ReactionBar'
import { ReportButton } from '@/components/ReportButton'

export const revalidate = 300

// Slugs from makeSlug use only these characters. Anything else is a 404 without a database lookup.
const SLUG_PATTERN = /^[a-z0-9-]{1,200}$/

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!SLUG_PATTERN.test(slug)) {
    notFound()
  }
  const event = await getPublishedEventBySlug(slug)
  if (!event) {
    notFound()
  }
  const { EVENTLOG_LOCALITY_TIMEZONE: timeZone } = getConfig()

  return (
    <main>
      <article>
        <h1>{event.title}</h1>
        <p>{formatEventRange(event.startsAt, event.endsAt, timeZone)}</p>
        <p>{formatCategory(event.category)}</p>
        {(event.venueName || event.address) && (
          <address>
            {event.venueName && <p>{event.venueName}</p>}
            {event.address && <p>{event.address}</p>}
          </address>
        )}
        {event.description && <p style={{ whiteSpace: 'pre-line' }}>{event.description}</p>}
        {event.sourceUrl && (
          <p>
            <a href={event.sourceUrl} rel="ugc nofollow noopener">
              Event source
            </a>
          </p>
        )}
      </article>
      <ReactionBar
        eventId={event.id}
        eventPath={`/events/${event.slug}`}
        initialCounts={{ goingCount: event.goingCount, interestedCount: event.interestedCount }}
      />
      <ReportButton eventId={event.id} eventPath={`/events/${event.slug}`} />
    </main>
  )
}
