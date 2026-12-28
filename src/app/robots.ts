import type { MetadataRoute } from 'next'
import { getConfig } from '@/lib/config'

// Per-user and write pages stay out of search results. Event pages and the listing remain open.
export default function robots(): MetadataRoute.Robots {
  const { APP_BASE_URL } = getConfig()
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/api',
        '/for-you',
        '/settings',
        '/events/new',
        '/events/*/edit',
        '/login',
        '/signup',
      ],
    },
    sitemap: `${APP_BASE_URL}/sitemap.xml`,
  }
}
