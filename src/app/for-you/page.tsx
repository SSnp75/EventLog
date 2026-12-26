import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/current-user'
import { getConfig } from '@/lib/config'
import { formatCategory, formatEventRange } from '@/lib/events/format'
import { loadFeedCandidates, loadUserSignals } from '@/lib/feed'
import { rankForUser } from '@/lib/ranking/ranking'

const FEED_SIZE = 50

// Per-user page: reads the session cookie, so it is rendered per request and never cached.
export default async function ForYouPage() {
  const user = await getCurrentUser()
  if (!user) {
    redirect('/login?next=/for-you')
  }
  const now = new Date()
  const [candidates, signals] = await Promise.all([loadFeedCandidates(now), loadUserSignals(user.id)])
  const events = rankForUser(candidates, signals, now).slice(0, FEED_SIZE)
  const { EVENTLOG_LOCALITY_NAME: localityName, EVENTLOG_LOCALITY_TIMEZONE: timeZone } = getConfig()
  const personalized = signals.interests.length > 0 || signals.reactions.length > 0

  return (
    <main>
      <h1>For you in {localityName}</h1>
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
        <ol>
          {events.map((event) => (
            <li key={event.id}>
              <article>
                <h2>
                  <Link href={`/events/${event.slug}`}>{event.title}</Link>
                </h2>
                <p>
                  {formatEventRange(
                    event.startsAt.toISOString(),
                    event.endsAt ? event.endsAt.toISOString() : null,
                    timeZone,
                  )}
                </p>
                {event.venueName && <p>{event.venueName}</p>}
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
