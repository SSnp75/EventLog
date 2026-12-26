// Tags purged by writes. Next's cache API compares them by exact string.
export const EVENTS_LIST_TAG = 'events:list'
// Sitemap rows have their own tag, so purging events:list does not reset the sitemap cache.
export const SITEMAP_TAG = 'events:sitemap'
