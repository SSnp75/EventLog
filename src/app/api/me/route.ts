import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { loadUserReaction } from '@/lib/reactions/store'

const NO_STORE = { 'Cache-Control': 'private, no-store' }

// With ?eventId=, a signed-in user also gets their reaction to that event.
export async function GET(request: Request) {
  const eventIdParam = new URL(request.url).searchParams.get('eventId')
  const eventId = eventIdParam === null ? null : z.uuid().safeParse(eventIdParam)
  if (eventId && !eventId.success) {
    return Response.json({ error: 'invalid_event_id' }, { status: 400, headers: NO_STORE })
  }
  const user = await getCurrentUser()
  if (!user) {
    return Response.json({ user: null }, { headers: NO_STORE })
  }
  const publicUser = { id: user.id, displayName: user.displayName, email: user.email }
  if (!eventId) {
    return Response.json({ user: publicUser }, { headers: NO_STORE })
  }
  const reaction = await loadUserReaction(user.id, eventId.data)
  return Response.json({ user: publicUser, reaction }, { headers: NO_STORE })
}
