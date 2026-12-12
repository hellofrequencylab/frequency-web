// CREW SPACE TOOLS (LIVE-2901, R8). The pure halves: who pays for Crew, which keys a Crew Space gets,
// and how the `crew` namespace reads with the switch off and on.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CREW_SPACE_TOOLS_FLAG, crewSpaceToolsOn, isBilledCrew } from './billed-crew'
import {
  ADDON_ENTITLEMENT_KEYS,
  ADDONS_ON_SALE,
  BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  CREW_SPACE_ENTITLEMENT_KEYS,
  SPACE_EMAIL_CUSTOM_IDENTITY_KEY,
} from './plans'
import {
  BILLING_NAMESPACE,
  CREW_NAMESPACE,
  spaceCanRunPlaybooks,
  spaceCanUseFullWebsite,
  spaceEntitlements,
  spaceHasEntitlement,
  type SpaceLike,
} from '@/lib/spaces/entitlements'
import { nextEntitlementsForFunctionToggle } from '@/lib/spaces/function-toggle'
import { targetForEntitlementKey } from './beta-notice'
import { programTeaseBody, programTeaseCta, programWall, programWallHref, programWallLabel } from '@/lib/spaces/program-wall'
import { CREW_DOOR_HREF, crmTeaseCopy, spaceToolWall } from '@/lib/spaces/tool-wall'
import { SPACE_PLAN_LABEL } from './plans'
import type { SpaceFunctionDef } from '@/lib/spaces/functions'
import { ENTITLEMENT_LABEL } from '@/lib/core/entitlement'

afterEach(() => {
  vi.unstubAllEnvs()
})

const on = () => vi.stubEnv(CREW_SPACE_TOOLS_FLAG, '1')
const off = () => vi.stubEnv(CREW_SPACE_TOOLS_FLAG, '')

describe('isBilledCrew', () => {
  it('is true only for the billed crew column with a paying status', () => {
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: 'active' })).toBe(true)
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: 'past_due' })).toBe(true)
  })

  it('never counts a comp, the beta grant, a canceled Crew or a free member', () => {
    // A comp written straight into the column (lib/auth/first-account.ts) carries no status.
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: null })).toBe(false)
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: 'canceled' })).toBe(false)
    expect(isBilledCrew({ membership_tier: 'free', membership_payment_status: 'active' })).toBe(false)
    expect(isBilledCrew({ membership_tier: 'supporter', membership_payment_status: 'active' })).toBe(false)
    expect(isBilledCrew({ membership_tier: null, membership_payment_status: null })).toBe(false)
    expect(isBilledCrew(null)).toBe(false)
  })

  it('reads an unwritten status as paying only when a Stripe member event was applied', () => {
    // NULL means "active, not yet written" (20260727000000, lib/pricing/dunning.ts) for a subscriber whose
    // last event predates the status write. A comp has no Stripe event, so it stays false.
    const at = '2026-10-01T00:00:00Z'
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: null, last_stripe_event_at: at })).toBe(true)
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: null, last_stripe_event_at: null })).toBe(false)
    expect(isBilledCrew({ membership_tier: 'crew', membership_payment_status: 'canceled', last_stripe_event_at: at })).toBe(false)
    expect(isBilledCrew({ membership_tier: 'free', membership_payment_status: null, last_stripe_event_at: at })).toBe(false)
  })

  it('counts the Household / Circle bundle OWNER, who pays, but not a seat covered by them', () => {
    const owner = { id: 'o1', membership_tier: 'crew', membership_payment_status: null, household_bundle_id: 'o1' }
    expect(isBilledCrew(owner)).toBe(true)
    // An old personal subscription the owner canceled does not hide the bundle they pay for now.
    expect(isBilledCrew({ ...owner, membership_payment_status: 'canceled' })).toBe(true)
    // The bundle ended (the RPC clears the link): no longer billed.
    expect(isBilledCrew({ ...owner, household_bundle_id: null })).toBe(false)
    // A seat: in somebody else's bundle.
    expect(isBilledCrew({ id: 's1', membership_tier: 'crew', membership_payment_status: null, household_bundle_id: 'o1' })).toBe(false)
  })
})

describe('the CREW_SPACE_TOOLS switch', () => {
  it('is off unless set to 1, true or on', () => {
    off()
    expect(crewSpaceToolsOn()).toBe(false)
    vi.stubEnv(CREW_SPACE_TOOLS_FLAG, 'yes')
    expect(crewSpaceToolsOn()).toBe(false)
    on()
    expect(crewSpaceToolsOn()).toBe(true)
  })
})

describe('CREW_SPACE_ENTITLEMENT_KEYS', () => {
  it('carries every management tool', () => {
    for (const key of ['crm', 'crm.playbooks', 'email', 'reporting', 'space_full_website', 'automation', 'multi_pipeline', 'team', 'program']) {
      expect(CREW_SPACE_ENTITLEMENT_KEYS).toContain(key)
    }
  })

  it('carries no payment, custom domain, sending identity, add-on or brand key', () => {
    expect(CREW_SPACE_ENTITLEMENT_KEYS).not.toContain(SPACE_EMAIL_CUSTOM_IDENTITY_KEY)
    expect(CREW_SPACE_ENTITLEMENT_KEYS).not.toContain('custom_domain')
    expect(CREW_SPACE_ENTITLEMENT_KEYS).not.toContain('whitelabel')
    // The add-on still ON SALE (the domain) never rides Crew. Vera AI left sale (LIVE-3670) and its Resonance
    // keys are a tool every paid plan carries, Crew included.
    for (const key of ADDONS_ON_SALE.flatMap((a) => [...ADDON_ENTITLEMENT_KEYS[a]])) expect(CREW_SPACE_ENTITLEMENT_KEYS).not.toContain(key)
    for (const key of CREW_SPACE_ENTITLEMENT_KEYS) expect(key).not.toMatch(/pay|sell|checkout|stripe|domain|identity|donat|tip/i)
  })

  it('is a subset of the Business depth', () => {
    for (const key of CREW_SPACE_ENTITLEMENT_KEYS) expect(BUSINESS_DEPTH_ENTITLEMENT_KEYS).toContain(key)
  })
})

const crewSpace = (extra: Record<string, unknown> = {}): SpaceLike => ({
  entitlements: { ...extra, [CREW_NAMESPACE]: Object.fromEntries(CREW_SPACE_ENTITLEMENT_KEYS.map((k) => [k, true])) },
})

describe('the crew namespace read', () => {
  it('reads as nothing while the switch is off', () => {
    off()
    expect(spaceEntitlements(crewSpace())).toEqual({})
    expect(spaceCanUseFullWebsite(crewSpace())).toBe(false)
    expect(spaceHasEntitlement(crewSpace(), 'program')).toBe(false)
  })

  it('unions the Crew tools while the switch is on, and is never a capability key itself', () => {
    on()
    expect(spaceCanUseFullWebsite(crewSpace())).toBe(true)
    expect(spaceCanRunPlaybooks(crewSpace())).toBe(true)
    expect(spaceHasEntitlement(crewSpace(), 'crm')).toBe(true)
    expect(spaceHasEntitlement(crewSpace(), CREW_NAMESPACE)).toBe(false)
    expect(spaceHasEntitlement(crewSpace(), 'custom_domain')).toBe(false)
  })

  it('keeps the operator revoke: an explicit top-level false beats the Crew grant', () => {
    on()
    expect(spaceHasEntitlement(crewSpace({ crm: false }), 'crm')).toBe(false)
    expect(spaceHasEntitlement(crewSpace({ crm: false }), 'email')).toBe(true)
  })

  it('sits beside the billing namespace without disturbing it', () => {
    on()
    const space = crewSpace({ [BILLING_NAMESPACE]: { 'crm.resonance': true } })
    expect(spaceHasEntitlement(space, 'crm.resonance')).toBe(true)
    expect(spaceHasEntitlement(space, 'program')).toBe(true)
  })

  it('refuses a function toggle whose key would clobber the crew namespace', () => {
    const def = { key: CREW_NAMESPACE } as unknown as SpaceFunctionDef
    expect(nextEntitlementsForFunctionToggle({}, def, false)).toBeNull()
    expect(nextEntitlementsForFunctionToggle({}, def, true)).toBeNull()
  })
})

describe('the lowest door for a management tool', () => {
  it('names Business while the switch is off', () => {
    off()
    expect(targetForEntitlementKey('program')).toEqual({ axis: 'plan', tier: 'business' })
    expect(programWallLabel()).toBe(SPACE_PLAN_LABEL.business)
  })

  it('names Crew while the switch is on, and still Business for a key Crew does not carry', () => {
    on()
    for (const key of ['program', 'crm', 'automation', 'team']) {
      expect(targetForEntitlementKey(key)).toEqual({ axis: 'tier', tier: 'crew' })
    }
    expect(programWallLabel()).toBe(ENTITLEMENT_LABEL.crew)
    expect(targetForEntitlementKey(SPACE_EMAIL_CUSTOM_IDENTITY_KEY)).toEqual({ axis: 'plan', tier: 'business' })
  })
})

describe('the tease door: label and link from one answer', () => {
  it('switch off: Business, linked to the Space billing page, for everyone', () => {
    off()
    for (const owner of [true, false]) {
      expect(programWall('river', owner)).toEqual({ label: SPACE_PLAN_LABEL.business, href: '/spaces/river/settings/billing', crewDoor: false })
      expect(spaceToolWall('crm', 'river', owner).href).toBe('/spaces/river/settings/billing')
    }
    expect(programWallHref('river')).toBe('/spaces/river/settings/billing')
    expect(programTeaseCta()).toBe(`See what ${SPACE_PLAN_LABEL.business} adds`)
  })

  it('switch on, the owner: Crew, linked to the member Crew door, worded for their own account', () => {
    on()
    expect(programWallHref('river', true)).toBe(CREW_DOOR_HREF)
    expect(programTeaseCta(true)).toBe(`See what ${ENTITLEMENT_LABEL.crew} adds`)
    expect(programTeaseBody(true)).toMatch(new RegExp(`^${ENTITLEMENT_LABEL.crew} on your own account carries Programs`))
    const crm = crmTeaseCopy(spaceToolWall('crm', 'river', true))
    expect(spaceToolWall('crm', 'river', true).href).toBe(CREW_DOOR_HREF)
    expect(crm.cta).toBe(`See what ${ENTITLEMENT_LABEL.crew} adds`)
    expect(crm.body).not.toMatch(/Business|allowance/)
    // Every tool the Program tease names is in the Crew key set.
    for (const key of ['program', 'automation', 'team', 'multi_pipeline']) expect(CREW_SPACE_ENTITLEMENT_KEYS).toContain(key)
  })

  it('switch on, a co-admin: still the Space plan, since Crew they buy gives this Space nothing', () => {
    on()
    expect(programWall('river', false)).toEqual({ label: SPACE_PLAN_LABEL.business, href: '/spaces/river/settings/billing', crewDoor: false })
    expect(programTeaseCta(false)).toBe(`See what ${SPACE_PLAN_LABEL.business} adds`)
    expect(crmTeaseCopy(spaceToolWall('crm', 'river', false)).cta).toBe(`See what ${SPACE_PLAN_LABEL.business} adds`)
  })
})
