import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Page not found' }

// Shown for unknown paths and for notFound() calls, such as an event that is hidden or removed.
export default function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <p>The page you asked for does not exist, or it is no longer listed.</p>
      <p>
        <Link href="/">Go to the listing</Link>
      </p>
    </main>
  )
}
