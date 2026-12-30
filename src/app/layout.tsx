import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import Script from 'next/script'
import { AuthNav } from '@/components/AuthNav'
import { InstallPrompt } from '@/components/InstallPrompt'
import { ServiceWorkerRegistration } from '@/components/ServiceWorkerRegistration'
import './globals.css'

// This layout must not call cookies() or headers(). Doing so would make every public page dynamic.
export const metadata: Metadata = {
  description: 'Upcoming local events from public sources.',
  applicationName: 'EventLog',
  appleWebApp: { capable: true, title: 'EventLog', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  other: { 'apple-mobile-web-app-capable': 'yes' },
  title: { default: 'EventLog', template: '%s · EventLog' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1a5fb4',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Script id="eventlog-install-capture" strategy="beforeInteractive">
          {`window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); window.__eventlogInstallPrompt = e; window.dispatchEvent(new Event('eventlog:installprompt')); });`}
        </Script>
        <ServiceWorkerRegistration />
        <header>
          <Link href="/">EventLog</Link> <AuthNav />
        </header>
        {children}
        <footer>
          <Link href="/privacy">Privacy notice</Link>
          {' | '}
          <Link href="/cookies">Cookie notice</Link>
          <InstallPrompt />
        </footer>
      </body>
    </html>
  )
}
