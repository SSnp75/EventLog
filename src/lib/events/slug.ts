import { randomInt } from 'node:crypto'

const BASE_MAX_LENGTH = 60
const SUFFIX_LENGTH = 8
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

// Lowercase ASCII words joined by hyphens, then `-` and the suffix. The suffix keeps
// slugs unique for events with the same title.
export function makeSlug(title: string, suffix: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BASE_MAX_LENGTH)
    .replace(/-+$/, '')
  return `${base || 'event'}-${suffix}`
}

export function randomSuffix(): string {
  let suffix = ''
  for (let i = 0; i < SUFFIX_LENGTH; i++) {
    suffix += ALPHABET[randomInt(ALPHABET.length)]
  }
  return suffix
}
