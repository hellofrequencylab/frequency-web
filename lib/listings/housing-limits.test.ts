import { describe, expect, it } from 'vitest'
import { HOUSING_LIMITS, housingNumberError } from './housing-limits'

const form = (values: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}

describe('housingNumberError (LIVE-4832)', () => {
  it('lets an ordinary home, blanks and every maximum through', () => {
    expect(housingNumberError(form({ rent: '1200', bedrooms: '2', bathrooms: '1.5', sqft: '' }))).toBeNull()
    expect(housingNumberError(form(Object.fromEntries(Object.entries(HOUSING_LIMITS).map(([k, v]) => [k, String(v.max)]))))).toBeNull()
  })

  it('names the box that is too big', () => {
    expect(housingNumberError(form({ rent: '99999999999999999999' }))).toBe('Rent can be up to 1,000,000.')
    expect(housingNumberError(form({ rent: '1200', lease_months: '601' }))).toBe('Lease months can be up to 600.')
  })
})
