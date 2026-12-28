import { describe, expect, it } from 'vitest'
import { needsKingCountyLegend } from '@/lib/events/attribution'

describe('needsKingCountyLegend', () => {
  it('is true for rows from the two King County datasets', () => {
    expect(needsKingCountyLegend('ixih-h5vd:abc123')).toBe(true)
    expect(needsKingCountyLegend('ihej-kxp4:def456')).toBe(true)
  })

  it('is true for the stored form of King County rows, "socrata:<dataset>:<hash>"', () => {
    expect(needsKingCountyLegend('socrata:ixih-h5vd:abc123')).toBe(true)
    expect(needsKingCountyLegend('socrata:ihej-kxp4:def456')).toBe(true)
  })
  it('is false for the Seattle permit dataset', () => {
    expect(needsKingCountyLegend('dm95-f8w5:2025-06')).toBe(false)
    expect(needsKingCountyLegend('socrata:dm95-f8w5:2025-06')).toBe(false)
  })

  it('is false for iCal, Ticketmaster, and user-created events', () => {
    expect(needsKingCountyLegend('ics:jazz-park-1@fixture.example')).toBe(false)
    expect(needsKingCountyLegend('ticketmaster:Z7r9jZ1A')).toBe(false)
    expect(needsKingCountyLegend(null)).toBe(false)
  })

  it('does not match a dataset id that only shares a prefix', () => {
    expect(needsKingCountyLegend('ixih-h5vdx:abc123')).toBe(false)
  })
})
