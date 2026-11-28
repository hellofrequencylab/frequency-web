import { describe, expect, it } from 'vitest'
import { paidPlanHint, planIntentFinish } from './plan-intent'
import { doorArrival } from './door'

describe('paidPlanHint', () => {
  it('keeps a paid plan and drops free, unknown and junk', () => {
    expect(paidPlanHint('business')).toBe('business')
    expect(paidPlanHint(['collective', 'x'])).toBe('collective')
    expect(paidPlanHint('free')).toBeNull()
    expect(paidPlanHint('platinum')).toBeNull()
    expect(paidPlanHint(undefined)).toBeNull()
    expect(paidPlanHint(42)).toBeNull()
  })
})

describe('the signed-out door carries the plan (SCAN-1362)', () => {
  it('is read back on the builder, paid plans only', () => {
    expect(doorArrival((k) => (k === 'plan' ? 'collective' : null)).plan).toBe('collective')
    expect(doorArrival((k) => (k === 'plan' ? 'free' : null)).plan).toBeUndefined()
  })
})

describe('planIntentFinish', () => {
  it('sends a free Space with a paid intent to its billing page on that plan', () => {
    expect(planIntentFinish({ slug: 'saltwater', plan: 'free', preferences: { planIntent: 'business' } })).toEqual({
      label: expect.any(String),
      href: '/spaces/saltwater/settings/billing?plan=business',
    })
  })
  it('says nothing once the Space is paid, or when no plan was named', () => {
    expect(planIntentFinish({ slug: 's', plan: 'business', preferences: { planIntent: 'business' } })).toBeNull()
    expect(planIntentFinish({ slug: 's', plan: 'free', preferences: {} })).toBeNull()
    expect(planIntentFinish(null)).toBeNull()
  })
})
