import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { AuthNav } from '@/components/AuthNav'
import './globals.css'

// This layout must not call cookies() or headers(). Doing so would make every public page dynamic.
export const metadata: Metadata = {
  title: { default: 'EventLog', template: '%s · EventLog' },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/">EventLog</Link> <AuthNav />
        </header>
        {children}
        <footer>
          <Link href="/privacy">Privacy notice</Link>
          {' | '}
          <Link href="/cookies">Cookie notice</Link>
        </footer>
      </body>
    </html>
  )
}
