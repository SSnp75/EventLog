'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { CATEGORIES } from '@/lib/categories'
import { replaceInterests } from '@/lib/interests/store'

// Form posts that name an unknown category fail validation and throw. Valid forms never send one.
const interestsSchema = z.array(z.enum(CATEGORIES))

export async function setInterestsAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/settings/interests')
  }
  const categories = interestsSchema.parse(formData.getAll('category'))
  await replaceInterests(actor.id, [...new Set(categories)])
  redirect('/settings/interests?saved=1')
}
