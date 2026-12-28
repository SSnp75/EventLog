import type { NextConfig } from 'next'

// Content Security Policy. Next.js inlines its runtime bootstrap, so scripts and styles allow
// 'unsafe-inline'. A nonce-based policy would need dynamic rendering on every page, which would end
// the cached event pages (see docs/deployment.md, Content Security Policy). 'unsafe-eval' is for next dev only.
function contentSecurityPolicy(nodeEnv: string | undefined): string {
  const scriptSrc = nodeEnv === 'development' ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'"
  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]
  if (nodeEnv === 'production') {
    directives.push('upgrade-insecure-requests')
  }
  return directives.join('; ')
}

// Read on each call, not at module load, so tests can change NODE_ENV.
function securityHeaders(): { key: string; value: string }[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(process.env.NODE_ENV) },
    { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Geolocation stays allowed for this origin because "Use my location" needs it.
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), payment=(), geolocation=(self)' },
  ]
}

// Lets a CDN store the unfiltered listing for the same 60 seconds as the origin query cache
// (LISTING_REVALIDATE_SECONDS in src/lib/listing.ts; tests/unit/caching-config.test.ts keeps them equal).
// Requests with q or page stay uncacheable.
const nextConfig: NextConfig = {
  // Removes the X-Powered-By header, which names the framework and version.
  poweredByHeader: false,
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
      // Security headers on every path. This rule does not set Cache-Control, so the listing rule above keeps its value.
      {
        source: '/:path*',
        headers: securityHeaders(),
      },
    ]
  },
}

export default nextConfig
