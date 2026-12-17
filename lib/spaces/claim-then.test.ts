import { describe, it, expect } from 'vitest'
import { claimLandingHref, claimPagePath, claimThenPlan } from './claim-then'

describe('claim then (one link: claim, then the Founding Year)', () => {
  it('accepts only the two Founding Year plans', () => {
    expect(claimThenPlan('collective')).toBe('collective')
    expect(claimThenPlan(['business'])).toBe('business')
    expect(claimThenPlan('https://evil.example')).toBeNull()
    expect(claimThenPlan('/admin')).toBeNull()
    expect(claimThenPlan(undefined)).toBeNull()
  })
  it('lands a named plan on the Yearly plan page, else on the Space', () => {
    expect(claimLandingHref('shearkarma', 'collective')).toBe('/spaces/shearkarma/settings/billing?plan=collective&period=year')
    expect(claimLandingHref('shearkarma', null)).toBe('/spaces/shearkarma?claimed=1')
  })
  it('keeps the plan through sign-in', () => {
    expect(claimPagePath('tok', 'business')).toBe('/spaces/claim/tok?then=business')
    expect(claimPagePath('tok', null)).toBe('/spaces/claim/tok')
  })
})
