import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { setInterestsAction } from '@/app/actions/interests'
import { getCurrentUser } from '@/lib/auth/current-user'
import { CATEGORIES } from '@/lib/categories'
import { formatCategory } from '@/lib/events/format'
import { loadInterests } from '@/lib/interests/store'

export const metadata: Metadata = { title: 'Interests' }

export default async function InterestsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[] }>
}) {
  const actor = await getCurrentUser()
  if (!actor) {
    redirect('/login?next=/settings/interests')
  }
  const { saved } = await searchParams
  const selected = new Set(await loadInterests(actor.id))
  return (
    <main>
      <h1>Interests</h1>
      <p>Choose the categories you care about. These shape your personal feed.</p>
      {saved === '1' && <p role="status">Saved.</p>}
      <form action={setInterestsAction}>
        <fieldset>
          {CATEGORIES.map((category) => (
            <p key={category}>
              <label>
                <input
                  type="checkbox"
                  name="category"
                  value={category}
                  defaultChecked={selected.has(category)}
                />{' '}
                {formatCategory(category)}
              </label>
            </p>
          ))}
        </fieldset>
        <button type="submit">Save interests</button>
      </form>
    </main>
  )
}
