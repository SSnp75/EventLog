'use client'

import { digestOf, ErrorPanel } from '@/components/ErrorPanel'

// Replaces the root layout when it fails, so it must render its own document.
export default function GlobalErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <ErrorPanel digest={digestOf(error)} retry={retry} />
      </body>
    </html>
  )
}
