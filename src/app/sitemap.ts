import type { MetadataRoute } from 'next'
import { getConfig } from '@/lib/config'
import { findSitemapRows } from '@/lib/events/store'
import { buildSitemapEntries, SITEMAP_MAX_URLS } from '@/lib/seo/sitemap'

// Regenerated at most once an hour, so an event that ended a day ago leaves the sitemap within that hour.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { APP_BASE_URL } = getConfig()
  const rows = await findSitemapRows(SITEMAP_MAX_URLS)
  return buildSitemapEntries(rows, APP_BASE_URL)
}
