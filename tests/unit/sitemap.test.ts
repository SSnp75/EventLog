import { describe, expect, it } from 'vitest'
import { buildSitemapEntries, SITEMAP_MAX_URLS } from '@/lib/seo/sitemap'

const updated = new Date('2030-04-30T12:00:00.000Z')

describe('buildSitemapEntries', () => {
  it('builds one entry per row with the event URL and updated_at as lastModified', () => {
    const entries = buildSitemapEntries(
      [
        { slug: 'jazz-night-ab12cd34', updatedAt: updated },
        { slug: 'food-fest-zz99yy88', updatedAt: new Date('2030-05-02T00:00:00.000Z') },
      ],
      'https://eventlog.example.com',
    )
    expect(entries).toEqual([
      { url: 'https://eventlog.example.com/events/jazz-night-ab12cd34', lastModified: updated },
      {
        url: 'https://eventlog.example.com/events/food-fest-zz99yy88',
        lastModified: new Date('2030-05-02T00:00:00.000Z'),
      },
    ])
  })

  it('returns an empty list when there are no rows', () => {
    expect(buildSitemapEntries([], 'https://eventlog.example.com')).toEqual([])
  })

  it('builds below the limit', () => {
    const rows = Array.from({ length: SITEMAP_MAX_URLS - 1 }, (_, i) => ({
      slug: `e-${i}`,
      updatedAt: updated,
    }))
    expect(buildSitemapEntries(rows, 'https://eventlog.example.com')).toHaveLength(SITEMAP_MAX_URLS - 1)
  })

  it('throws at the 50,000 URL limit', () => {
    const rows = Array.from({ length: SITEMAP_MAX_URLS }, (_, i) => ({ slug: `e-${i}`, updatedAt: updated }))
    expect(() => buildSitemapEntries(rows, 'https://eventlog.example.com')).toThrow(/50000 limit/)
  })
})
