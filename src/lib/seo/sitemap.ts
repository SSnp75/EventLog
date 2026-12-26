// Sitemap protocol limit per file. Chunking into several files is the next step when the count grows.
export const SITEMAP_MAX_URLS = 50000
export const SITEMAP_REVALIDATE_SECONDS = 3600

export type SitemapEventRow = { slug: string; updatedAt: Date }

export function buildSitemapEntries(
  rows: SitemapEventRow[],
  baseUrl: string,
): { url: string; lastModified: Date }[] {
  if (rows.length >= SITEMAP_MAX_URLS) {
    throw new Error(
      `Sitemap would list ${rows.length} URLs, at or above the ${SITEMAP_MAX_URLS} limit. Split it into several sitemaps first.`,
    )
  }
  return rows.map((row) => ({
    url: `${baseUrl}/events/${row.slug}`,
    lastModified: row.updatedAt,
  }))
}
