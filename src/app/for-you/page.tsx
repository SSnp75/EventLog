import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/current-user'
import { getConfig } from '@/lib/config'
import { KING_COUNTY_LEGEND } from '@/lib/events/attribution'
import { formatCategory, formatEventRange } from '@/lib/events/format'
import { loadUserSignals } from '@/lib/feed'
import { loadPlaceCandidates } from '@/lib/location/candidates'
import { rankForPlace } from '@/lib/location/scope'
import { SCOPE_LABELS } from '@/lib/listing'
import { getPlaces } from '@/lib/places/cached'
import { resolveDefaultPlace } from '@/lib/places/place'
import { getHomePlace } from '@/lib/places/store'

const FEED_SIZE = 50

// Per-user page: reads the session cookie, so it is rendered per request and never cached.
export default async function ForYouPage() {
  const user = await getCurrentUser()
  if (!user) {
    redirect('/login?next=/for-you')
  }
  const now = new Date()
  const [homePlace, places, signals] = await Promise.all([
    getHomePlace(user.id),
    getPlaces(),
    loadUserSignals(user.id),
  ])
  const place = homePlace ?? resolveDefaultPlace(places, getConfig().EVENTLOG_DEFAULT_PLACE)
  if (!place) {
    redirect('/')
  }
  const candidates = await loadPlaceCandidates(place, now, '')
  const events = rankForPlace(candidates, place, signals, now).slice(0, FEED_SIZE)
  const personalized = signals.interests.length > 0 || signals.reactions.length > 0

  return (
    <main>
      <h1>For you in {place.name}</h1>
      {!homePlace && (
        <p>
          Showing the default place. <Link href="/settings/location">Set your home place</Link> to see
          events near you.
        </p>
      )}
      {!personalized && (
        <p>
          Choose interests or react to events to tune this feed. Until then it shows the most popular
          upcoming events.
        </p>
      )}
      {events.length === 0 ? (
        <p>
          No upcoming events in the next 30 days yet. <Link href="/events/new">Log an event</Link>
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
                <p>
                  {formatEventRange(
                    event.startsAt.toISOString(),
                    event.endsAt ? event.endsAt.toISOString() : null,
                    place.timeZone,
                  )}
                </p>
                {event.venueName && <p>{event.venueName}</p>}
                {event.kingCountyLegend && <p>{KING_COUNTY_LEGEND}</p>}
                <p>
                  {formatCategory(event.category)} · {event.goingCount} going · {event.interestedCount}{' '}
                  interested
                </p>
              </article>
            </li>
          ))}
        </ol>
      )}
    </main>
  )
}
