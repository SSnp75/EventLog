import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthForm } from '@/components/AuthForm'
import { safeNextPath } from '@/lib/auth/safe-next'

export const metadata: Metadata = { title: 'Log in' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  const nextPath = safeNextPath(Array.isArray(next) ? next[0] : next)
  return (
    <main>
      <h1>Log in</h1>
      <AuthForm mode="login" next={nextPath} />
      <p>
        No account yet?{' '}
        <Link href={`/signup?next=${encodeURIComponent(nextPath)}`}>Sign up</Link>
      </p>
    </main>
  )
}
