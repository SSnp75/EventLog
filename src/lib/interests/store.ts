import { getSql } from '@/db/client'
import type { Category } from '@/lib/categories'

export async function loadInterests(userId: string): Promise<Category[]> {
  const rows = await getSql()<{ category: Category }[]>`
    SELECT category FROM user_interests WHERE user_id = ${userId} ORDER BY category
  `
  return rows.map((row) => row.category)
}

// Replaces the whole set in one transaction, so a reader never sees a half-updated set.
export async function replaceInterests(userId: string, categories: Category[]): Promise<void> {
  await getSql().begin(async (tx) => {
    await tx`DELETE FROM user_interests WHERE user_id = ${userId}`
    if (categories.length > 0) {
      await tx`
        INSERT INTO user_interests (user_id, category)
        SELECT ${userId}, c FROM unnest(${categories}::text[]) AS c
      `
    }
  })
}
