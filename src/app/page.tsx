import type { Metadata } from 'next'
import Link from 'next/link'
import { getConfig } from '@/lib/config'
import { formatCategory, formatEventRange } from '@/lib/events/format'
import { getGeneralListing, parseListingParams } from '@/lib/listing'

const { APP_BASE_URL, EVENTLOG_LOCALITY_NAME: metadataLocality } = getConfig()

// Canonical is the site root, so /?q=... and /?page=2 point search engines at the main listing.
export const metadata: Metadata = {
  title: { absolute: `EventLog: upcoming events in ${metadataLocality}` },
  description: `Upcoming events in ${metadataLocality}, listed by the community and public event sources.`,
  alternates: { canonical: APP_BASE_URL },
}

// Reading searchParams makes this route dynamic. The listing data itself is cached for 60 seconds.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>
}) {
  const query = parseListingParams(await searchParams)
  const { events, hasNextPage } = await getGeneralListing(query)
  const { EVENTLOG_LOCALITY_NAME: localityName, EVENTLOG_LOCALITY_TIMEZONE: timeZone } = getConfig()

  const pageLink = (page: number) => {
    const params = new URLSearchParams()
    if (query.q) params.set('q', query.q)
    if (page > 1) params.set('page', String(page))
    const search = params.toString()
    return search ? `/?${search}` : '/'
  }

  return (
    <main>
      <h1>Upcoming events in {localityName}</h1>
      <form action="/" method="get">
        <label>
          Search{' '}
          <input name="q" type="search" maxLength={100} defaultValue={query.q} />
        </label>{' '}
        <button type="submit">Search</button>
      </form>

      {events.length === 0 ? (
        <p>
          {query.q ? 'No matching events.' : 'No upcoming events yet.'}{' '}
          <Link href="/events/new">Log an event</Link>
        </p>
      ) : (
        <ol>
          {events.map((event) => (
            <li key={event.id}>
              <article>
                <h2>
                  <Link href={`/events/${event.slug}`}>{event.title}</Link>
                </h2>
                <p>{formatEventRange(event.startsAt, event.endsAt, timeZone)}</p>
                {event.venueName && <p>{event.venueName}</p>}
                <p>
                  {formatCategory(event.category)} · {event.goingCount} going ·{' '}
                  {event.interestedCount} interested
                </p>
              </article>
            </li>
          ))}
        </ol>
      )}

      <nav aria-label="Pagination">
        {query.page > 1 && <Link href={pageLink(query.page - 1)}>Previous</Link>}{' '}
        {hasNextPage && <Link href={pageLink(query.page + 1)}>Next</Link>}
      </nav>
    </main>
  )
}
