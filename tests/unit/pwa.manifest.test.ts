import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import manifest from '@/app/manifest'

function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(path.join(process.cwd(), 'public', file))
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  expect([...bytes.subarray(0, 8)]).toEqual(signature)
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

describe('web app manifest', () => {
  const data = manifest()

  it('has the EventLog identity and standalone display', () => {
    expect(data.name).toBe('EventLog')
    expect(data.short_name).toBe('EventLog')
    expect(data.start_url).toBe('/')
    expect(data.scope).toBe('/')
    expect(data.display).toBe('standalone')
    expect(data.theme_color).toBe('#1a5fb4')
    expect(data.background_color).toBe('#ffffff')
  })

  it('lists 192, 512, and maskable 512 icons with real PNG sizes', () => {
    const icons = data.icons ?? []
    const expected = [
      { src: '/icons/icon-192.png', size: '192x192', purpose: 'any', pixels: 192 },
      { src: '/icons/icon-512.png', size: '512x512', purpose: 'any', pixels: 512 },
      { src: '/icons/icon-maskable-512.png', size: '512x512', purpose: 'maskable', pixels: 512 },
    ]
    expect(icons).toHaveLength(expected.length)
    for (const want of expected) {
      const icon = icons.find((entry) => entry.src === want.src)
      expect(icon, want.src).toBeDefined()
      expect(icon?.sizes).toBe(want.size)
      expect(icon?.purpose).toBe(want.purpose)
      expect(pngSize(want.src.slice(1))).toEqual({ width: want.pixels, height: want.pixels })
    }
  })

  it('has a 180x180 apple touch icon file for iOS', () => {
    expect(pngSize('icons/apple-touch-icon.png')).toEqual({ width: 180, height: 180 })
  })
})
