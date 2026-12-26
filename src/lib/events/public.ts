import { unstable_cache } from 'next/cache'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { findPublishedEventBySlug } from './store'

// Event pages are cached for 300 seconds. The tag is `events:list` because the id is not known
// before this lookup. Writes that purge `events:list` therefore also refresh event pages.
export const getPublishedEventBySlug = unstable_cache(
  (slug: string) => findPublishedEventBySlug(slug),
  ['published-event-by-slug'],
  { tags: [EVENTS_LIST_TAG], revalidate: 300 },
)
