import { getCurrentUser } from '@/lib/auth/current-user'

export async function GET() {
  const user = await getCurrentUser()
  return Response.json(
    { user: user ? { id: user.id, displayName: user.displayName, email: user.email } : null },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
