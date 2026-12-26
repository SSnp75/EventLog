import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '@/lib/categories'

describe('smoke', () => {
  it('runs the unit test runner with the @ alias', () => {
    expect(CATEGORIES).toHaveLength(10)
  })
})
