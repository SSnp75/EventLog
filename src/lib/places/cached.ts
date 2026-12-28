import { unstable_cache } from 'next/cache'
import { listPlaces } from '@/lib/places/store'

// Places change rarely, so the list has its own tag. The agent does not purge it.
export const PLACES_LIST_TAG = 'places:list'
export const PLACES_REVALIDATE_SECONDS = 3600

export const getPlaces = unstable_cache(() => listPlaces(), ['places-list'], {
  tags: [PLACES_LIST_TAG],
  revalidate: PLACES_REVALIDATE_SECONDS,
})
