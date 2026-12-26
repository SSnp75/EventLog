import type { MetadataRoute } from 'next'
import { unstable_cache } from 'next/cache'
import { connection } from 'next/server'
import { SITEMAP_TAG } from '@/lib/cache-tags'
import { getConfig } from '@/lib/config'
import { findSitemapRows } from '@/lib/events/store'
import { buildSitemapEntries, SITEMAP_MAX_URLS, SITEMAP_REVALIDATE_SECONDS } from '@/lib/seo/sitemap'

// Cached values are serialized, so updatedAt is stored as an ISO string and turned back into a Date below.
const getSitemapRows = unstable_cache(
  async (limit: number) =>
    (await findSitemapRows(limit)).map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString() })),
  ['sitemap-rows'],
  { tags: [SITEMAP_TAG], revalidate: SITEMAP_REVALIDATE_SECONDS },
)

// Renders on the first request, not at build, so `npm run build` needs no database.
// The event list is cached for an hour, so an event that ended a day ago leaves the sitemap within that hour.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection()
  const { APP_BASE_URL } = getConfig()
  const rows = await getSitemapRows(SITEMAP_MAX_URLS)
  return buildSitemapEntries(
    rows.map((row) => ({ slug: row.slug, updatedAt: new Date(row.updatedAt) })),
    APP_BASE_URL,
  )
}
