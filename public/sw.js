// EventLog service worker. Cache rules live in sw-policy.js so they can be unit tested.
importScripts('/sw-policy.js')

const { CACHE_NAME, CACHE_PREFIX, OFFLINE_PATH, PRECACHE_PATHS, classify, isStorable } = self.EventLogCachePolicy

function unavailable() {
  return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
}

async function offlinePage() {
  const cache = await caches.open(CACHE_NAME)
  return (await cache.match(OFFLINE_PATH)) || unavailable()
}

async function networkFirstHtml(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (isStorable(response.status, response.redirected, response.headers.get('Cache-Control'))) {
      await cache.put(request, response.clone())
    }
    return response
  } catch {
    return (await cache.match(request)) || (await offlinePage())
  }
}

async function networkOnlyWithOfflinePage(request) {
  try {
    return await fetch(request)
  } catch {
    return offlinePage()
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (isStorable(response.status, response.redirected, response.headers.get('Cache-Control'))) {
    await cache.put(request, response.clone())
  }
  return response
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_PATHS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const kind = classify({
    method: request.method,
    url: request.url,
    mode: request.mode,
    hasRscHeader: request.headers.has('RSC'),
    origin: self.location.origin,
  })
  if (kind === 'bypass') return
  if (kind === 'html') {
    event.respondWith(networkFirstHtml(request))
  } else if (kind === 'offline-only') {
    event.respondWith(networkOnlyWithOfflinePage(request))
  } else {
    event.respondWith(cacheFirst(request))
  }
})
