import { describe, it, expect, beforeEach, vi } from 'vitest'

// THE METER SEAM AS THE ONE READ BOUNDARY FOR PURCHASED ALLOWANCES (Path B pricing answers 1 and 4).
// space-allowance.test.ts locks the three rules of the seam with no ledger in the picture. This file
// locks what a paid allocation may and may not do to a verdict:
//
//   - it can only RAISE a cap: the higher of the plan's cap and the purchased quantity applies;
//   - it never stacks with the plan's cap, and never caps an unlimited plan;
//   - it applies where the plan row says 0, and where no plan row exists yet;
//   - a ledger that cannot be read is "no allocation": the plan's cap applies and nothing throws;
//   - the root hub, the beta grace window, staff waivers and the grandfather floor all still hold.

const { mockGatesLive, spaceRow, waivedRow, mockPurchased } = vi.hoisted(() => ({
  mockGatesLive: vi.fn(),
  spaceRow: vi.fn(),
  waivedRow: vi.fn(),
  mockPurchased: vi.fn(),
}))

vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: mockGatesLive }))
vi.mock('@/lib/pricing/allocations', () => ({ purchasedAllowance: mockPurchased }))
// ONE KEY IS HELD ROWLESS ON PURPOSE. The meters work adds plan rows for the new keys; whichever of
// them land, this key keeps answering "no plan row" here, so the rowless path stays tested after the
// two branches are joined. Every other key reads the real meter map.
vi.mock('@/lib/pricing/feature-meters', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./feature-meters')>()
  return { ...actual, featureMeter: (key: string) => (key === 'onesky_client_reports' ? null : actual.featureMeter(key)) }
})
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table !== 'spaces') throw new Error(`unexpected table ${table}`)
      return {
        select: (columns: string) => ({
          eq: () => ({ maybeSingle: columns === 'limits_waived' ? waivedRow : spaceRow }),
        }),
      }
    },
  }),
}))

import { spaceAllowanceHeadroom, spaceAllowanceVerdict } from './space-allowance'
import { PLACEHOLDER_METER_LIMITS } from './feature-meters'

const BUSINESS_QR = PLACEHOLDER_METER_LIMITS.space_qr!.business! // 3
const BUSINESS_CRM = PLACEHOLDER_METER_LIMITS.space_crm!.business! // 5,000

/** A key a Space can buy an allowance for, held with no plan row by the mock above. */
const ROWLESS_KEY = 'onesky_client_reports'

beforeEach(() => {
  mockGatesLive.mockReset().mockResolvedValue(true)
  spaceRow.mockReset().mockResolvedValue({ data: { type: 'business', plan: 'business' } })
  waivedRow.mockReset().mockResolvedValue({ data: { limits_waived: false }, error: null })
  mockPurchased.mockReset().mockResolvedValue(null)
})

describe('the higher allowance applies, and two grants never stack', () => {
  it('a purchased quantity above the plan cap becomes the cap', async () => {
    mockPurchased.mockResolvedValue(51)
    const v = await spaceAllowanceVerdict('s1', 'space_qr', BUSINESS_QR, { alwaysOn: true })
    expect(v).toMatchObject({ allowed: true, allowance: 51, effective: 51, remaining: 51 - BUSINESS_QR, enforced: true, purchased: 51, purchasedApplies: true, plan: 'business' })
    expect(mockPurchased).toHaveBeenCalledWith('s1', 'space_qr')
  })

  it('the purchased cap is a real cap: the 52nd is refused', async () => {
    mockPurchased.mockResolvedValue(51)
    expect((await spaceAllowanceVerdict('s1', 'space_qr', 50, { alwaysOn: true })).allowed).toBe(true)
    const full = await spaceAllowanceVerdict('s1', 'space_qr', 51, { alwaysOn: true })
    expect(full.allowed).toBe(false)
    expect(full.remaining).toBe(0)
  })

  it('NEVER STACKS: plan 5,000 plus purchased 6,000 is 6,000, not 11,000', async () => {
    mockPurchased.mockResolvedValue(6_000)
    const v = await spaceAllowanceVerdict('s1', 'space_crm', 0)
    expect(v.allowance).toBe(6_000)
    expect(v.allowance).not.toBe(BUSINESS_CRM + 6_000)
  })

  it('a purchased quantity at or below the plan cap changes nothing', async () => {
    for (const bought of [BUSINESS_CRM, BUSINESS_CRM - 1, 0]) {
      mockPurchased.mockResolvedValue(bought)
      const v = await spaceAllowanceVerdict('s1', 'space_crm', 10)
      expect(v.allowance).toBe(BUSINESS_CRM)
      expect(v.purchasedApplies).toBe(false)
      expect(v.purchased).toBe(bought)
    }
  })

  it('applies to a key the plan row gives 0 (a free Space with a standalone QR add-on)', async () => {
    spaceRow.mockResolvedValue({ data: { type: 'business', plan: 'free' } })
    expect((await spaceAllowanceVerdict('s1', 'space_qr', 0, { alwaysOn: true })).allowed).toBe(false) // plan alone: 0
    mockPurchased.mockResolvedValue(25)
    const v = await spaceAllowanceVerdict('s1', 'space_qr', 0, { alwaysOn: true })
    expect(v).toMatchObject({ allowed: true, allowance: 25, plan: 'free', purchasedApplies: true })
  })

  it('headroom reads the purchased cap', async () => {
    mockPurchased.mockResolvedValue(51)
    expect(await spaceAllowanceHeadroom('s1', 'space_qr', 11, { alwaysOn: true })).toBe(40)
  })
})

describe('an unlimited plan stays unlimited', () => {
  it('a purchased number never caps a rung the plan leaves open, and the ledger is not even read', async () => {
    spaceRow.mockResolvedValue({ data: { type: 'business', plan: 'collective' } })
    mockPurchased.mockResolvedValue(60)
    const v = await spaceAllowanceVerdict('s1', 'space_journey_publish', 500)
    expect(v).toMatchObject({ allowed: true, allowance: null, enforced: false })
    expect(mockPurchased).not.toHaveBeenCalled()
  })
})

describe('a key with no plan row yet', () => {
  it('with no allocation it stays granted, as every rowless key always was', async () => {
    const v = await spaceAllowanceVerdict('s1', ROWLESS_KEY, 10_000)
    expect(v).toMatchObject({ allowed: true, enforced: false, allowance: null })
  })

  it('with an allocation, the purchased quantity is the cap', async () => {
    mockPurchased.mockResolvedValue(24)
    expect(await spaceAllowanceVerdict('s1', ROWLESS_KEY, 23)).toMatchObject({ allowed: true, allowance: 24, enforced: true, purchasedApplies: true })
    expect((await spaceAllowanceVerdict('s1', ROWLESS_KEY, 24)).allowed).toBe(false)
  })

  it('a key that can never be bought and has no row answers before any read', async () => {
    const v = await spaceAllowanceVerdict('s1', 'space_whitelabel', 10_000)
    expect(v.allowed).toBe(true)
    expect(mockGatesLive).not.toHaveBeenCalled()
    expect(spaceRow).not.toHaveBeenCalled()
    expect(mockPurchased).not.toHaveBeenCalled()
  })

  it('does not bite before the gates are live', async () => {
    mockGatesLive.mockResolvedValue(false)
    mockPurchased.mockResolvedValue(1)
    const v = await spaceAllowanceVerdict('s1', ROWLESS_KEY, 10_000)
    expect(v).toMatchObject({ allowed: true, enforced: false })
    expect(mockPurchased).not.toHaveBeenCalled()
  })
})

describe('🔴 fail-safe: an unreadable ledger is "no allocation", never a refusal the plan would not make', () => {
  it('a read that THROWS leaves the plan cap exactly as it was', async () => {
    mockPurchased.mockRejectedValue(new Error('ledger down'))
    const below = await spaceAllowanceVerdict('s1', 'space_crm', BUSINESS_CRM - 1)
    expect(below).toMatchObject({ allowed: true, allowance: BUSINESS_CRM, purchased: null, purchasedApplies: false })
    expect((await spaceAllowanceVerdict('s1', 'space_crm', BUSINESS_CRM)).allowed).toBe(false) // the plan's own refusal
  })

  it('a read that throws on a rowless key grants', async () => {
    mockPurchased.mockRejectedValue(new Error('ledger down'))
    expect((await spaceAllowanceVerdict('s1', ROWLESS_KEY, 10_000)).allowed).toBe(true)
  })

  it.each([[Number.NaN], [-5], ['51'], [undefined], [Number.POSITIVE_INFINITY]])('a nonsense quantity (%s) is no allocation', async (junk) => {
    mockPurchased.mockResolvedValue(junk)
    expect((await spaceAllowanceVerdict('s1', 'space_crm', 0)).allowance).toBe(BUSINESS_CRM)
  })
})

describe('the three rules of the seam still hold with a ledger in the picture', () => {
  it('the root hub is exempt and the ledger is not read for it', async () => {
    spaceRow.mockResolvedValue({ data: { type: 'root', plan: null } })
    mockPurchased.mockResolvedValue(1)
    const v = await spaceAllowanceVerdict('root', 'space_qr', 36, { alwaysOn: true })
    expect(v).toMatchObject({ allowed: true, exempt: true, enforced: false })
    expect(mockPurchased).not.toHaveBeenCalled()
  })

  it('nothing is read or enforced while the gates are not live', async () => {
    mockGatesLive.mockResolvedValue(false)
    mockPurchased.mockResolvedValue(1)
    expect((await spaceAllowanceVerdict('s1', 'space_crm', 10_000_000)).enforced).toBe(false)
    expect(mockPurchased).not.toHaveBeenCalled()
  })

  it('GRANDFATHER FLOOR: after an allocation lapses, everything already made is kept and only growth stops', async () => {
    // 40 codes were made under a 51-code mix. The mix has lapsed: the ledger now answers null.
    mockPurchased.mockResolvedValue(null)
    const v = await spaceAllowanceVerdict('s1', 'space_qr', 40, { alwaysOn: true })
    expect(v.allowance).toBe(BUSINESS_QR) // the published cap is the plan's again
    expect(v.effective).toBe(40) // the applied cap is never below what they hold
    expect(v.grandfathered).toBe(true)
    expect(v.remaining).toBe(0)
    expect(v.allowed).toBe(false) // the 41st is refused; the 40 are untouched
  })

  it('the grandfather floor also holds above a purchased cap', async () => {
    mockPurchased.mockResolvedValue(51)
    const v = await spaceAllowanceVerdict('s1', 'space_qr', 80, { alwaysOn: true })
    expect(v).toMatchObject({ allowance: 51, effective: 80, grandfathered: true, remaining: 0, allowed: false })
  })

  it('a staff-waived Space has no cap, purchased or not', async () => {
    waivedRow.mockResolvedValue({ data: { limits_waived: true }, error: null })
    mockPurchased.mockResolvedValue(51)
    expect(await spaceAllowanceVerdict('s1', 'space_qr', 5_000, { alwaysOn: true })).toMatchObject({ allowed: true, enforced: false, allowance: null })
    expect(await spaceAllowanceVerdict('s1', ROWLESS_KEY, 5_000)).toMatchObject({ allowed: true, enforced: false })
  })
})
