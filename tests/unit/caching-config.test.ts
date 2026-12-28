import { describe, expect, it } from 'vitest'
import { LISTING_REVALIDATE_SECONDS } from '@/lib/listing'
import { SITEMAP_REVALIDATE_SECONDS } from '@/lib/seo/sitemap'
import * as eventPage from '@/app/events/[slug]/page'
import nextConfig from '../../next.config'
describe('cache timing configuration', () => {
  it('revalidates the listing every 60 seconds', () => {
    expect(LISTING_REVALIDATE_SECONDS).toBe(60)
  })
  it('revalidates event pages every 300 seconds', () => {
    expect(eventPage.revalidate).toBe(300)
  })
  it('caches the sitemap event list for 3600 seconds', () => {
    expect(SITEMAP_REVALIDATE_SECONDS).toBe(3600)
  })
})
describe('listing CDN header', () => {
  it('sends a public s-maxage header on / only when q and page are absent', async () => {
    const rules = await nextConfig.headers!()
    const listing = rules.find((rule) => rule.source === '/')
    expect(listing?.missing).toEqual([
      { type: 'query', key: 'q' },
      { type: 'query', key: 'page' },
    ])
    expect(listing?.headers).toEqual([{ key: 'Cache-Control', value: 'public, s-maxage=60' }])
  })
  it('uses the origin listing window for s-maxage', async () => {
    const rules = await nextConfig.headers!()
    const listing = rules.find((rule) => rule.source === '/')
    expect(listing?.headers).toEqual([
      { key: 'Cache-Control', value: `public, s-maxage=${LISTING_REVALIDATE_SECONDS}` },
    ])
  })
  it('adds no other rule that sets Cache-Control', async () => {
    const rules = await nextConfig.headers!()
    const withCacheControl = rules.filter((rule) =>
      rule.headers.some((header) => header.key.toLowerCase() === 'cache-control'),
    )
    expect(withCacheControl).toHaveLength(1)
  })
})
