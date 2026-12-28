import { getSql } from '@/db/client'
import type { Place } from '@/lib/places/place'

type PlaceRow = {
  id: string
  slug: string
  name: string
  region: string
  country_code: string
  latitude: number
  longitude: number
  time_zone: string
}

function toPlace(row: PlaceRow): Place {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    region: row.region,
    countryCode: row.country_code,
    latitude: row.latitude,
    longitude: row.longitude,
    timeZone: row.time_zone,
  }
}

export async function listPlaces(): Promise<Place[]> {
  const rows = await getSql()<PlaceRow[]>`
    SELECT id, slug, name, region, country_code, latitude, longitude, time_zone
    FROM places
    ORDER BY name
  `
  return rows.map(toPlace)
}

export async function findPlaceBySlug(slug: string): Promise<Place | null> {
  const rows = await getSql()<PlaceRow[]>`
    SELECT id, slug, name, region, country_code, latitude, longitude, time_zone
    FROM places
    WHERE slug = ${slug}
  `
  return rows[0] ? toPlace(rows[0]) : null
}

export async function getHomePlace(userId: string): Promise<Place | null> {
  const rows = await getSql()<PlaceRow[]>`
    SELECT p.id, p.slug, p.name, p.region, p.country_code, p.latitude, p.longitude, p.time_zone
    FROM user_home_places h
    JOIN places p ON p.id = h.place_id
    WHERE h.user_id = ${userId}
  `
  return rows[0] ? toPlace(rows[0]) : null
}

export async function setHomePlace(userId: string, placeId: string): Promise<void> {
  await getSql()`
    INSERT INTO user_home_places (user_id, place_id, updated_at)
    VALUES (${userId}, ${placeId}, now())
    ON CONFLICT (user_id) DO UPDATE SET place_id = EXCLUDED.place_id, updated_at = now()
  `
}

export async function clearHomePlace(userId: string): Promise<void> {
  await getSql()`DELETE FROM user_home_places WHERE user_id = ${userId}`
}
