import { describe, expect, it } from 'vitest'
import { LISTING_REVALIDATE_SECONDS } from '@/lib/listing'
import * as eventPage from '@/app/events/[slug]/page'
import * as sitemapRoute from '@/app/sitemap'

describe('cache timing configuration', () => {
  it('revalidates the listing every 60 seconds', () => {
    expect(LISTING_REVALIDATE_SECONDS).toBe(60)
  })

  it('revalidates event pages every 300 seconds', () => {
    expect(eventPage.revalidate).toBe(300)
  })

  it('revalidates the sitemap every 3600 seconds', () => {
    expect(sitemapRoute.revalidate).toBe(3600)
  })
})
