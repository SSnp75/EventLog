'use client'

import { digestOf, ErrorPanel } from '@/components/ErrorPanel'

// Error boundary for the pages under the root layout. The error itself is not shown.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorPanel digest={digestOf(error)} retry={retry} />
}
