'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { logoutAction } from '@/app/actions/auth'

type NavUser = { id: string; displayName: string; email: string }

// Login state comes from /api/me on the client, so the server-rendered HTML of
// public pages does not depend on the visitor's cookies.
export function AuthNav() {
  const [user, setUser] = useState<NavUser | null | undefined>(undefined)
  const [pending, startTransition] = useTransition()
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    let active = true
    fetch('/api/me', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: { user: NavUser | null }) => {
        if (active) setUser(body.user)
      })
      .catch(() => {
        if (active) setUser(null)
      })
    return () => {
      active = false
    }
  }, [pathname])

  if (user === undefined) {
    return null
  }

  if (user === null) {
    return (
      <nav aria-label="Account">
        <Link href="/login">Log in</Link> <Link href="/signup">Sign up</Link>
      </nav>
    )
  }

  return (
    <nav aria-label="Account">
      <Link href="/for-you">For you</Link> <Link href="/events/new">Log event</Link>{' '}
      <Link href="/settings/interests">Interests</Link>{' '}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await logoutAction()
            setUser(null)
            router.push('/')
          })
        }
      >
        Log out
      </button>
    </nav>
  )
}
