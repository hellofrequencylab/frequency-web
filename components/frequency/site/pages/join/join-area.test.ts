import { describe, expect, it } from 'vitest'
import { joinAreaFrom } from './join-area'

const h = (city?: string, region?: string) => (name: string) =>
  name === 'x-vercel-ip-city' ? (city ?? null) : name === 'x-vercel-ip-country-region' ? (region ?? null) : null

describe('joinAreaFrom (LIVE-3593)', () => {
  it('reads North County, including encoded names', () => {
    expect(joinAreaFrom(h('Carlsbad', 'CA')).kind).toBe('north-county')
    expect(joinAreaFrom(h('San%20Marcos', 'CA'))).toEqual({ kind: 'north-county', city: 'San Marcos' })
  })
  it('reads the rest of San Diego as nearby', () => {
    expect(joinAreaFrom(h('San%20Diego', 'CA'))).toEqual({ kind: 'nearby', city: 'San Diego' })
  })
  it('names any other city as away', () => {
    expect(joinAreaFrom(h('Austin', 'TX'))).toEqual({ kind: 'away', city: 'Austin' })
    // A Vista outside California is not Vista, CA.
    expect(joinAreaFrom(h('Vista', 'NY')).kind).toBe('away')
  })
  it('falls back to unknown on a missing or odd header', () => {
    expect(joinAreaFrom(h()).kind).toBe('unknown')
    expect(joinAreaFrom(h('%E0%A4%A')).kind).toBe('unknown')
    expect(joinAreaFrom(h('<script>')).kind).toBe('unknown')
  })
})
