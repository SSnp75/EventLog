// Pure cache rules for the EventLog service worker. Loaded by public/sw.js with importScripts,
// and evaluated directly by tests/unit/pwa.cache-policy.test.ts. Keep this file free of browser APIs.
(function () {
  const CACHE_VERSION = 'v1'
  const CACHE_PREFIX = 'eventlog-pwa-'
  const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION
  const OFFLINE_PATH = '/offline'
  const PRECACHE_PATHS = [
    '/offline',
    '/manifest.webmanifest',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/icon-maskable-512.png',
    '/icons/apple-touch-icon.png',
  ]

  // Pages that read the session or a signed-in user's data. Never stored, never precached.
  const PRIVATE_PREFIXES = ['/settings', '/admin', '/api', '/login', '/signup', '/for-you']

  function isPrivatePath(pathname) {
    if (PRIVATE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true
    if (pathname === '/events/new') return true
    return /^\/events\/[^/]+\/edit$/.test(pathname)
  }

  // Public pages that render the same HTML for every visitor. Only these are stored.
  function isPublicHtmlPath(pathname) {
    if (isPrivatePath(pathname)) return false
    return /^\/$/.test(pathname) || /^\/privacy$/.test(pathname) || /^\/cookies$/.test(pathname) || /^\/events\/[^/]+$/.test(pathname)
  }

  function isStorable(status, redirected, cacheControl) {
    if (status !== 200 || redirected) return false
    return !(cacheControl && /no-store|private/i.test(cacheControl))
  }

  // Decides how the worker treats one request.
  // 'bypass': do not call respondWith; the browser handles it as before.
  // 'html': network first, store public pages, fall back to cache or the offline page.
  // 'offline-only': network only; on failure show the offline page. Nothing is stored.
  // 'static': cache first for build assets, icons, and the manifest.
  function classify(request) {
    if (request.method.toUpperCase() !== 'GET') return 'bypass'
    const url = new URL(request.url)
    if (url.origin !== request.origin) return 'bypass'
    if (request.hasRscHeader) return 'bypass'
    if (request.mode === 'navigate') {
      return isPublicHtmlPath(url.pathname) ? 'html' : 'offline-only'
    }
    const path = url.pathname
    if (path.startsWith('/_next/static/') || path.startsWith('/icons/') || path === '/manifest.webmanifest') {
      return 'static'
    }
    return 'bypass'
  }

  globalThis.EventLogCachePolicy = {
    CACHE_VERSION,
    CACHE_PREFIX,
    CACHE_NAME,
    OFFLINE_PATH,
    PRECACHE_PATHS,
    isPrivatePath,
    isPublicHtmlPath,
    isStorable,
    classify,
  }
})()
