import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getConfig } from '@/lib/config'
import { KING_COUNTY_LEGEND } from '@/lib/events/attribution'
import { formatCategory, formatEventRange } from '@/lib/events/format'
import { getPublishedEventBySlug } from '@/lib/events/public'
import { buildEventJsonLd, serializeJsonLd } from '@/lib/seo/event-jsonld'
import { buildEventMetadata } from '@/lib/seo/metadata'
import { ReactionBar } from '@/components/ReactionBar'
import { OwnerControls } from '@/components/OwnerControls'
import { ReportButton } from '@/components/ReportButton'

export const revalidate = 300

// An empty list means no event is prerendered at build time, so `next build` does not read the
// database. Without generateStaticParams, a dynamic route is not cached, so this export is what
// keeps each event page on ISR: rendered on the first request, then cached for `revalidate` seconds.
export function generateStaticParams() {
  return []
}

// Slugs from makeSlug use only these characters. Anything else is a 404 without a database lookup.
const SLUG_PATTERN = /^[a-z0-9-]{1,200}$/

// Shared by generateMetadata and the page. Hidden, removed, and unknown events end in notFound(),
// so no metadata or JSON-LD is emitted for them.
async function loadEvent(params: Promise<{ slug: string }>) {
  const { slug } = await params
  if (!SLUG_PATTERN.test(slug)) {
    notFound()
  }
  const event = await getPublishedEventBySlug(slug)
  if (!event) {
    notFound()
  }
  return event
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const event = await loadEvent(params)
  const { APP_BASE_URL, EVENTLOG_LOCALITY_NAME: localityName } = getConfig()
  return buildEventMetadata(event, { baseUrl: APP_BASE_URL, localityName })
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const event = await loadEvent(params)
  const {
    APP_BASE_URL: baseUrl,
    EVENTLOG_LOCALITY_NAME: localityName,
    EVENTLOG_LOCALITY_TIMEZONE: timeZone,
  } = getConfig()
  const jsonLd = buildEventJsonLd(event, { baseUrl, localityName })

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <article>
        <h1>{event.title}</h1>
        <p>{formatEventRange(event.startsAt, event.endsAt, timeZone)}</p>
        <p>{formatCategory(event.category)}</p>
        {event.summary && <p>{event.summary}</p>}
        {event.kingCountyLegend && <p>{KING_COUNTY_LEGEND}</p>}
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
      <OwnerControls eventId={event.id} slug={event.slug} />
      <ReactionBar
        eventId={event.id}
        eventPath={`/events/${event.slug}`}
        initialCounts={{ goingCount: event.goingCount, interestedCount: event.interestedCount }}
      />
      <ReportButton eventId={event.id} eventPath={`/events/${event.slug}`} />
    </main>
  )
}
