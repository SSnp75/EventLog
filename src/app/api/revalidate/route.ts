import { createHash, timingSafeEqual } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { z } from 'zod'
import { EVENTS_LIST_TAG } from '@/lib/cache-tags'
import { getConfig } from '@/lib/config'
const EVENT_TAG_PREFIX = 'event:'
// Only the listing tag and one event tag per event id are accepted.
function isAllowedTag(tag: string): boolean {
  if (tag === EVENTS_LIST_TAG) {
    return true
  }
  return tag.startsWith(EVENT_TAG_PREFIX) && z.uuid().safeParse(tag.slice(EVENT_TAG_PREFIX.length)).success
}
const bodySchema = z.object({
  tags: z.array(z.string().refine(isAllowedTag, 'unknown tag')).min(1).max(50),
})
// Compares digests, not the raw values, so the check takes the same time whatever the header length.
function bearerMatches(header: string | null, secret: string): boolean {
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest()
  const actual = createHash('sha256').update(header ?? '').digest()
  return timingSafeEqual(expected, actual)
}
// Called by the agent, which runs in another process, so new events show up without waiting for the cache window.
export async function POST(request: Request) {
  const secret = getConfig().REVALIDATE_SECRET
  if (!secret) {
    return new Response(null, { status: 404 })
  }
  if (!bearerMatches(request.headers.get('authorization'), secret)) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'invalid_body' }, { status: 400 })
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'invalid_body' }, { status: 400 })
  }
  // Expire immediately: this request comes from outside a Server Action, so updateTag is not available.
  for (const tag of parsed.data.tags) {
    revalidateTag(tag, { expire: 0 })
  }
  return new Response(null, { status: 204 })
}
