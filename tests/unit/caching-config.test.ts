import { describe, expect, it } from 'vitest'
import { LISTING_REVALIDATE_SECONDS } from '@/lib/listing'
import { SITEMAP_REVALIDATE_SECONDS } from '@/lib/seo/sitemap'
import * as eventPage from '@/app/events/[slug]/page'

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
