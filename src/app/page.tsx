import type { Metadata } from 'next'
import Link from 'next/link'
import { PlaceFinder } from '@/components/PlaceFinder'
import { getConfig } from '@/lib/config'
import { KING_COUNTY_LEGEND } from '@/lib/events/attribution'
import { formatCategory, formatEventRange } from '@/lib/events/format'
import { getPlaceListing, parseListingParams, SCOPE_LABELS } from '@/lib/listing'
import { getPlaces } from '@/lib/places/cached'
import { resolveDefaultPlace, type Place } from '@/lib/places/place'

const { APP_BASE_URL } = getConfig()

// Canonical is the site root, so /?place=..., /?q=... and /?page=2 point search engines at the main listing.
export const metadata: Metadata = {
  title: { absolute: 'EventLog: upcoming events near you' },
  description: 'Upcoming events near you, ordered local first, from public event sources.',
  alternates: { canonical: APP_BASE_URL },
}

// Reading searchParams makes this route dynamic. The listing data itself is cached for 60 seconds.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[]; place?: string | string[] }>
}) {
  const params = await searchParams
  const query = parseListingParams(params)
  const places = await getPlaces()
  const requested = Array.isArray(params.place) ? params.place[0] : params.place
  // An unknown or missing place slug falls back to the configured default place.
  const place =
    places.find((option) => option.slug === requested) ??
    resolveDefaultPlace(places, getConfig().EVENTLOG_DEFAULT_PLACE)
  if (!place) {
    return (
      <main>
        <h1>Upcoming events</h1>
        <p>No places are set up yet.</p>
      </main>
    )
  }
  const { events, hasNextPage } = await getPlaceListing(place.slug, query)

  return (
    <main>
      <h1>Upcoming events near {place.name}</h1>
      <form action="/" method="get" className="place-form">
        <label>
          Place{' '}
          <select name="place" defaultValue={place.slug}>
            {places.map((option) => (
              <option key={option.slug} value={option.slug}>
                {option.name}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Search <input name="q" type="search" maxLength={100} defaultValue={query.q} enterKeyHint="search" />
        </label>{' '}
        <button type="submit">Show events</button>
      </form>
      <PlaceFinder places={places} />

      {events.length === 0 ? (
        <p>
          {query.q ? 'No matching events.' : 'No upcoming events yet.'}{' '}
          <Link href="/events/new">Log an event</Link>
        </p>
      ) : (
        <ol className="event-list">
          {events.map((event) => (
            <li key={event.id}>
              <article>
                <p>{SCOPE_LABELS[event.scope]}</p>
                <h2>
                  <Link href={`/events/${event.slug}`}>{event.title}</Link>
                </h2>
                {event.summary && <p>{event.summary}</p>}
                <p>{formatEventRange(event.startsAt, event.endsAt, place.timeZone)}</p>
                {event.venueName && <p>{event.venueName}</p>}
                {event.kingCountyLegend && <p>{KING_COUNTY_LEGEND}</p>}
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
        {query.page > 1 && <Link href={pageLink(place, query, query.page - 1)}>Previous</Link>}{' '}
        {hasNextPage && <Link href={pageLink(place, query, query.page + 1)}>Next</Link>}
      </nav>
    </main>
  )
}

function pageLink(place: Place, query: { q: string; page: number }, page: number): string {
  const params = new URLSearchParams({ place: place.slug })
  if (query.q) params.set('q', query.q)
  if (page > 1) params.set('page', String(page))
  return `/?${params.toString()}`
}
