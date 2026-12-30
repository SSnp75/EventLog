import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'You are offline',
  robots: { index: false, follow: false },
}

export default function OfflinePage() {
  return (
    <main>
      <h1>You are offline</h1>
      <p>This device has no connection to EventLog. Pages you opened recently may still open.</p>
      <p>
        <Link href="/">Try again</Link>
      </p>
    </main>
  )
}
