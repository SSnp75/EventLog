import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { setHomePlaceAction } from '@/app/actions/location'
import { getCurrentUser } from '@/lib/auth/current-user'
import { getPlaces } from '@/lib/places/cached'
import { getHomePlace } from '@/lib/places/store'

export const metadata: Metadata = { title: 'Home place' }

export default async function LocationPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[] }>
}) {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/settings/location')
  }
  const { saved } = await searchParams
  const [places, home] = await Promise.all([getPlaces(), getHomePlace(actor.id)])
  return (
    <main>
      <h1>Home place</h1>
      <p>Your home place sets the city for your personal feed on /for-you.</p>
      {saved === '1' && <p role="status">Saved.</p>}
      <form action={setHomePlaceAction} className="place-form">
        <label>
          Home place{' '}
          <select name="place" defaultValue={home?.slug ?? ''}>
            <option value="">No home place</option>
            {places.map((place) => (
              <option key={place.slug} value={place.slug}>
                {place.name}
              </option>
            ))}
          </select>
        </label>{' '}
        <button type="submit">Save home place</button>
      </form>
    </main>
  )
}
