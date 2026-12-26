import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthForm } from '@/components/AuthForm'
import { safeNextPath } from '@/lib/auth/safe-next'

export const metadata: Metadata = { title: 'Sign up' }

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const { next } = await searchParams
  const nextPath = safeNextPath(Array.isArray(next) ? next[0] : next)
  return (
    <main>
      <h1>Sign up</h1>
      <AuthForm mode="signup" next={nextPath} />
      <p>
        Already have an account?{' '}
        <Link href={`/login?next=${encodeURIComponent(nextPath)}`}>Log in</Link>
      </p>
    </main>
  )
}
