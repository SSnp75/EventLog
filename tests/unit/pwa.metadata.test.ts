import { describe, expect, it } from 'vitest'
import { metadata, viewport } from '@/app/layout'
import manifest from '@/app/manifest'

describe('PWA metadata', () => {
  it('sets a description and Apple web app tags', () => {
    expect(metadata.description).toBeTruthy()
    expect(metadata.appleWebApp).toMatchObject({ capable: true, title: 'EventLog' })
    expect(metadata.icons).toMatchObject({ apple: '/icons/apple-touch-icon.png' })
    expect(metadata.other).toMatchObject({ 'apple-mobile-web-app-capable': 'yes' })
  })

  it('keeps the existing viewport values and matches the manifest theme color', () => {
    expect(viewport.width).toBe('device-width')
    expect(viewport.initialScale).toBe(1)
    expect(viewport.viewportFit).toBe('cover')
    expect(viewport.themeColor).toBe(manifest().theme_color)
  })
})
