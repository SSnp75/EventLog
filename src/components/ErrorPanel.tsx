'use client'

import Link from 'next/link'

// Shared by error.tsx and global-error.tsx. It never renders the error message, because messages can
// carry internal details. The digest is a reference that matches the server-side log entry, when Next sets one.
export function digestOf(error: unknown): string | null {
  const digest = (error as { digest?: unknown } | null)?.digest
  return typeof digest === 'string' ? digest : null
}

export function ErrorPanel({ digest, retry }: { digest: string | null; retry: () => void }) {
  return (
    <main>
      <h1>Something went wrong</h1>
      <p>An unexpected error stopped this page from loading. Try again, or go back to the listing.</p>
      <p>
        <button type="button" onClick={() => retry()}>
          Try again
        </button>{' '}
        <Link href="/">Go to the listing</Link>
      </p>
      {digest && <p>Reference: {digest}</p>}
    </main>
  )
}
