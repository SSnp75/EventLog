'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { clearHomePlace, findPlaceBySlug, setHomePlace } from '@/lib/places/store'

// An empty value clears the home place. An unknown slug throws before any write.
const homePlaceSchema = z.string().max(100)

export async function setHomePlaceAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/settings/location')
  }
  const slug = homePlaceSchema.parse(formData.get('place') ?? '')
  if (slug === '') {
    await clearHomePlace(actor.id)
  } else {
    const place = await findPlaceBySlug(slug)
    if (!place) {
      throw new Error('Unknown place')
    }
    await setHomePlace(actor.id, place.id)
  }
  redirect('/settings/location?saved=1')
}
