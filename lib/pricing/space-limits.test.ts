import { describe, it, expect } from 'vitest'
import {
  SPACE_NEEDS_CREW_HREF,
  canCreateSpace,
  isPaidSpacePlan,
  newSpaceNeedsCrew,
  newSpaceNeedsCrewLine,
  spaceCreationBlock,
  spaceCreationBlockReason,
} from './space-limits'
import { ENTITLEMENT_LABEL } from '@/lib/core/entitlement'
import { SPACE_PLANS, SPACE_PLAN_LABEL } from './plans'

// Space-creation cap (ADR-810, opened by ADR-876), the PURE rule: ANY member → 1 space (a free Space
// is open to everyone, which is what /pricing promises), owning a paid space → unlimited. These lock
// the funnel boundaries + the plain-voice block reason.

describe('isPaidSpacePlan', () => {
  it('business and nonprofit are paid; free (and legacy → free) is not', () => {
    expect(isPaidSpacePlan('business')).toBe(true)
    expect(isPaidSpacePlan('nonprofit')).toBe(true)
    expect(isPaidSpacePlan('free')).toBe(false)
    expect(isPaidSpacePlan(null)).toBe(false)
    expect(isPaidSpacePlan(undefined)).toBe(false)
  })

  it('🔴 EVERY plan above the free floor is paid, including collective and independent', () => {
    // The regression this exists for: the predicate was an allow-list of two labels, written before
    // `collective` and `independent` joined SPACE_PLANS, and never updated. Every paid Space in
    // production is `collective`, so every paying customer read as UNPAID and silently failed the
    // multi-Space unlock this module grants. It was invisible because provision.ts wraps the block in
    // featureGatesLive() — false during the beta grace window, and true by itself once it closes.
    //
    // Asserted by ITERATING SPACE_PLANS rather than by naming labels, so adding a plan and forgetting
    // this predicate fails here instead of failing a customer.
    for (const plan of SPACE_PLANS) {
      expect(isPaidSpacePlan(plan), `${plan} should be ${plan === 'free' ? 'unpaid' : 'paid'}`).toBe(plan !== 'free')
    }
  })

  it('an unknown label is NOT paid (default-deny through asSpacePlan)', () => {
    // A typo must never grant the unlock. asSpacePlan narrows anything unrecognised to 'free'.
    expect(isPaidSpacePlan('busines')).toBe(false)
    expect(isPaidSpacePlan('')).toBe(false)
  })

  it('legacy paid labels narrow through asSpacePlan and read paid', () => {
    // pro/practitioner/whitelabel/organization all remap forward (business or nonprofit), so a space
    // still carrying a legacy plan label is not wrongly treated as free.
    expect(isPaidSpacePlan('pro')).toBe(true)
    expect(isPaidSpacePlan('organization')).toBe(true)
  })
})

describe('canCreateSpace', () => {
  it('a FREE member gets their first space (ADR-876: a free Space is open to anyone)', () => {
    expect(canCreateSpace({ tier: 'free', ownedSpaceCount: 0, ownsPaidSpace: false })).toBe(true)
    // The cap itself still holds: the SECOND space is the Business upgrade.
    expect(canCreateSpace({ tier: 'free', ownedSpaceCount: 1, ownsPaidSpace: false })).toBe(false)
  })

  it('Crew gets exactly one space too (the tier no longer decides the first)', () => {
    expect(canCreateSpace({ tier: 'crew', ownedSpaceCount: 0, ownsPaidSpace: false })).toBe(true)
    expect(canCreateSpace({ tier: 'crew', ownedSpaceCount: 1, ownsPaidSpace: false })).toBe(false)
  })

  it('owning a paid space lifts the cap entirely (run multiple)', () => {
    // Even a free personal tier can run more spaces once one of theirs is a paid Business/Non Profit.
    expect(canCreateSpace({ tier: 'crew', ownedSpaceCount: 5, ownsPaidSpace: true })).toBe(true)
    expect(canCreateSpace({ tier: 'free', ownedSpaceCount: 3, ownsPaidSpace: true })).toBe(true)
  })

  it('a null/undefined tier still gets the first space (the tier is not consulted)', () => {
    expect(canCreateSpace({ tier: null, ownedSpaceCount: 0, ownsPaidSpace: false })).toBe(true)
    expect(canCreateSpace({ tier: undefined, ownedSpaceCount: 0, ownsPaidSpace: false })).toBe(true)
    expect(canCreateSpace({ tier: null, ownedSpaceCount: 1, ownsPaidSpace: false })).toBe(false)
  })
})

describe('spaceCreationBlockReason', () => {
  it('is null when the create is allowed', () => {
    expect(spaceCreationBlockReason({ tier: 'crew', ownedSpaceCount: 0, ownsPaidSpace: false })).toBeNull()
  })

  it('never blocks a member from their FIRST space, whatever their tier (ADR-876)', () => {
    expect(spaceCreationBlockReason({ tier: 'free', ownedSpaceCount: 0, ownsPaidSpace: false })).toBeNull()
    expect(spaceCreationBlockReason({ tier: null, ownedSpaceCount: 0, ownsPaidSpace: false })).toBeNull()
  })

  it('the remaining block reason names Business, not Crew, and stays plain', () => {
    const reason = spaceCreationBlockReason({ tier: 'free', ownedSpaceCount: 1, ownsPaidSpace: false })
    expect(reason).toContain('Business')
    expect(reason).not.toContain('Crew') // the first space is no longer a Crew feature
    expect(reason).not.toContain('—') // CONTENT-VOICE §10: no em dash
  })

  it('routes a Crew member at their cap to Business for more than one', () => {
    const reason = spaceCreationBlockReason({ tier: 'crew', ownedSpaceCount: 1, ownsPaidSpace: false })
    expect(reason).toContain('Business')
    expect(reason).not.toContain('—')
  })
})

// A NEW SPACE NEEDS CREW AFTER THE BETA (LIVE-2902, R9). The switch and the beta end decide whether
// the rule is on; billed Crew or a paid Space opens the door; the refusal names Crew and types no price.
describe('newSpaceNeedsCrew', () => {
  const betaEndsAt = new Date('2027-01-31T23:59:59-08:00')
  const before = new Date('2027-01-31T12:00:00-08:00')
  const after = new Date('2027-02-01T00:00:01-08:00')

  it('is off before the beta ends, even with the switch on', () => {
    expect(newSpaceNeedsCrew({ flagOn: true, now: before, betaEndsAt })).toBe(false)
    expect(newSpaceNeedsCrew({ flagOn: true, now: betaEndsAt, betaEndsAt })).toBe(false)
  })

  it('is on after the beta ends with the switch on', () => {
    expect(newSpaceNeedsCrew({ flagOn: true, now: after, betaEndsAt })).toBe(true)
  })

  it('stays off with the switch off, whatever the date', () => {
    expect(newSpaceNeedsCrew({ flagOn: false, now: after, betaEndsAt })).toBe(false)
    expect(newSpaceNeedsCrew({ flagOn: false, now: before, betaEndsAt })).toBe(false)
  })
})

describe('canCreateSpace after the beta (requireCrewForNew)', () => {
  it('refuses a member who does not pay for Crew', () => {
    expect(canCreateSpace({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: false })).toBe(false)
    expect(canCreateSpace({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true })).toBe(false)
  })

  it('opens the first Space for a member who pays for Crew', () => {
    expect(canCreateSpace({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: true })).toBe(true)
  })

  it('an owner of a paid Space passes without Crew', () => {
    expect(canCreateSpace({ ownedSpaceCount: 1, ownsPaidSpace: true, requireCrewForNew: true, billedCrew: false })).toBe(true)
    expect(spaceCreationBlock({ ownedSpaceCount: 3, ownsPaidSpace: true, requireCrewForNew: true, billedCrew: false })).toBeNull()
  })

  it('with the cap not live, a billed Crew owner of a free Space may open another', () => {
    expect(canCreateSpace({ ownedSpaceCount: 1, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: true, capLive: false })).toBe(true)
    expect(canCreateSpace({ ownedSpaceCount: 1, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: false, capLive: false })).toBe(false)
  })

  it('with the rule off, nothing changes (the first Space stays open to everyone)', () => {
    expect(canCreateSpace({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: false, billedCrew: false })).toBe(true)
    expect(canCreateSpace({ ownedSpaceCount: 5, ownsPaidSpace: false, capLive: false })).toBe(true)
  })

  it('the refusal names Crew through the label, links /upgrade, and types no price', () => {
    const block = spaceCreationBlock({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: false })
    expect(block).not.toBeNull()
    expect(block!.reason).toContain(ENTITLEMENT_LABEL.crew)
    expect(block!.href).toBe(SPACE_NEEDS_CREW_HREF)
    expect(SPACE_NEEDS_CREW_HREF).toBe('/upgrade')
    expect(block!.reason).not.toMatch(/[$%\d]/)
    expect(block!.reason).not.toContain('—')
  })

  it('a member who came from a paid plan card is told the plan follows Crew, and the hint grants nothing', () => {
    const block = spaceCreationBlock({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: false, plan: 'business' })
    expect(block).not.toBeNull()
    expect(block!.reason).toContain(SPACE_PLAN_LABEL.business)
    expect(block!.reason).toContain(ENTITLEMENT_LABEL.crew)
    expect(block!.href).toBe(SPACE_NEEDS_CREW_HREF)
    expect(block!.reason).not.toMatch(/[$%\d—]/)
    expect(spaceCreationBlock({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: false, plan: 'collective' })!.reason).toContain(SPACE_PLAN_LABEL.collective)
    expect(canCreateSpace({ ownedSpaceCount: 0, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: false, plan: 'business' })).toBe(false)
    expect(newSpaceNeedsCrewLine('free')).toBe(newSpaceNeedsCrewLine())
  })

  it('at the cap, the Business line stands (Crew alone would not open a second Space)', () => {
    const block = spaceCreationBlock({ ownedSpaceCount: 1, ownsPaidSpace: false, requireCrewForNew: true, billedCrew: true })
    expect(block?.reason).toContain('Business')
    expect(block?.href).toBeNull()
  })
})
