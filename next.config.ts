import type { NextConfig } from 'next'
// Lets a CDN store the unfiltered listing for the same 60 seconds as the origin query cache
// (LISTING_REVALIDATE_SECONDS in src/lib/listing.ts; tests/unit/caching-config.test.ts keeps them equal).
// Requests with q or page stay uncacheable.
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/',
        missing: [
          { type: 'query', key: 'q' },
          { type: 'query', key: 'page' },
        ],
        headers: [{ key: 'Cache-Control', value: 'public, s-maxage=60' }],
      },
    ]
  },
}
export default nextConfig
