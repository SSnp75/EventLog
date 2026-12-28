import type postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'
import { getSql } from '@/db/client'
import { clearHomePlace, getHomePlace, listPlaces, setHomePlace } from '@/lib/places/store'

const sql = getSql()

afterAll(async () => {
  await sql.end()
})

async function insertUser(suffix: string): Promise<string> {
  const [user] = await sql<{ id: string }[]>`
    INSERT INTO users (email, password_hash, display_name)
    VALUES (${`places-test-${suffix}@example.com`}, 'x', 'Places Test')
    RETURNING id
  `
  return user.id
}

describe('places schema', () => {
  it('seeds six US places', async () => {
    const rows = await sql<{ country_code: string }[]>`SELECT country_code FROM places`
    expect(rows).toHaveLength(6)
    expect(rows.every((row) => row.country_code === 'US')).toBe(true)
  })

  it('rejects a place whose country code is not two uppercase letters', async () => {
    await expect(
      sql.begin(async (tx: postgres.TransactionSql) => {
        await tx`
          INSERT INTO places (slug, name, region, country_code, latitude, longitude, time_zone)
          VALUES ('bad-country-test', 'Bad', 'XX', 'usa', 0, 0, 'UTC')
        `
      }),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('removes home place rows when the user is deleted', async () => {
    const userId = await insertUser(`cascade-${Date.now()}`)
    const [place] = await sql<{ id: string }[]>`SELECT id FROM places WHERE slug = 'chicago-il'`
    await setHomePlace(userId, place.id)

    await sql`DELETE FROM users WHERE id = ${userId}`

    const rows = await sql`SELECT 1 FROM user_home_places WHERE user_id = ${userId}`
    expect(rows).toHaveLength(0)
  })

  it('round-trips a home place and clears it', async () => {
    const userId = await insertUser(`home-${Date.now()}`)
    try {
      const places = await listPlaces()
      const seattle = places.find((place) => place.slug === 'seattle-wa')
      expect(seattle).toBeDefined()

      await setHomePlace(userId, seattle!.id)
      expect((await getHomePlace(userId))?.slug).toBe('seattle-wa')

      await clearHomePlace(userId)
      expect(await getHomePlace(userId)).toBeNull()
    } finally {
      await sql`DELETE FROM users WHERE id = ${userId}`
    }
  })
})
