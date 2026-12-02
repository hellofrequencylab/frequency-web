import { describe, it, expect, beforeEach, vi } from 'vitest'

// FOUNDING STATUS grant. Locked invariants (ADR-599):
//   1. grantFoundingStatus (targeted, member) creates an ACTIVE row applying the locked rate AND
//      sets profiles.is_founding_member=true.
//   2. THE NO-CHARGE INVARIANT: grant NEVER writes charged_at (money moves only via the gated
//      billing path).
//   3. IDEMPOTENT: granting an already-active founder is a no-op (granted 0), not a re-charge.
// The reserve arm and its test went with the retired Founding Business cohort (SCAN-501): both
// reserveFounding and foundingBusinessTakenInCity had no caller outside this file.
// The DB + the founding config are mocked; the loose service-role handle is captured per table.

const { inserts, updates, maybeSingle } = vi.hoisted(() => ({
  inserts: [] as { table: string; row: unknown }[],
  updates: [] as { table: string; patch: unknown }[],
  maybeSingle: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle }), maybeSingle, then: (r: (v: unknown) => void) => r({ data: [], error: null }) }),
        in: () => ({ then: (r: (v: unknown) => void) => r({ data: [], error: null }) }),
      }),
      insert: (row: unknown) => {
        inserts.push({ table, row })
        return Promise.resolve({ data: null, error: null })
      },
      update: (patch: unknown) => {
        updates.push({ table, patch })
        return { eq: () => Promise.resolve({ data: null, error: null }) }
      },
    }),
  }),
}))

vi.mock('@/lib/pricing/settings', () => ({
  getFoundingConfig: vi.fn(async () => ({
    member_one_time_cents: 25000,
    member_cap: 150,
    business_monthly_cents: 3900,
    business_take_bps: 300,
    business_city_cap: 25,
  })),
}))

import { grantFoundingStatus, lapseFoundingStatus, revokeFoundingRecognition } from './status'
import { asFoundingConfig, foundingBusinessSpotsRemaining, FOUNDING_DEFAULT } from '@/lib/pricing/founding'

beforeEach(() => {
  inserts.length = 0
  updates.length = 0
  maybeSingle.mockReset()
  maybeSingle.mockResolvedValue({ data: null, error: null })
})

describe('founding config (pure)', () => {
  it('falls back to defaults for garbage input', () => {
    expect(asFoundingConfig(null)).toEqual(FOUNDING_DEFAULT)
    expect(asFoundingConfig({ business_take_bps: 'oops' }).business_take_bps).toBe(300)
  })
  it('spots-remaining never goes negative and honors the cap', () => {
    expect(foundingBusinessSpotsRemaining(FOUNDING_DEFAULT, 0)).toBe(25)
    expect(foundingBusinessSpotsRemaining(FOUNDING_DEFAULT, 25)).toBe(0)
    expect(foundingBusinessSpotsRemaining(FOUNDING_DEFAULT, 99)).toBe(0)
  })
})

describe('grantFoundingStatus - grant correctness + no-charge', () => {
  it('member (targeted, new): creates an active row and sets is_founding_member, no charged_at', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null })
    const res = await grantFoundingStatus({ profileId: 'p-1', kind: 'member' })
    expect(res).toEqual({ data: { granted: 1 } })
    const founding = inserts.find((i) => i.table === 'founding_members')?.row as Record<string, unknown>
    expect(founding.status).toBe('active')
    expect(founding.locked_rate_cents).toBe(25000)
    expect('charged_at' in founding).toBe(false)
    expect(updates.some((u) => u.table === 'profiles' && (u.patch as Record<string, unknown>).is_founding_member === true)).toBe(true)
  })

  it('idempotent: an already-active founder grants 0 (never re-charges)', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-1', profile_id: 'p-1', kind: 'member', status: 'active', reserved_at: 'x' },
      error: null,
    })
    const res = await grantFoundingStatus({ profileId: 'p-1' })
    expect(res).toEqual({ data: { granted: 0 } })
    expect(updates.some((u) => u.table === 'founding_members')).toBe(false)
  })

  it('reserved -> active flips status without ever writing charged_at', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-2', profile_id: 'p-2', kind: 'member', status: 'reserved', reserved_at: 'x' },
      error: null,
    })
    const res = await grantFoundingStatus({ profileId: 'p-2' })
    expect(res).toEqual({ data: { granted: 1 } })
    const patch = updates.find((u) => u.table === 'founding_members')?.patch as Record<string, unknown>
    expect(patch.status).toBe('active')
    expect('charged_at' in patch).toBe(false)
  })
})

// ── LAPSE: the other half of the lifecycle (ADR-880) ─────────────────────────────────────────────
// ADR-875 promises the founding rate "for as long as the subscription is maintained". Until now
// NOTHING in the repo ever wrote status='lapsed', so a founder who stopped paying stayed one forever,
// badge and locked rate. These lock the write, and lock how NARROW it is.

describe('lapseFoundingStatus', () => {
  it('flips an ACTIVE space founder to lapsed', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-9', space_id: 'space-1', kind: 'business', status: 'active', reserved_at: 'x' },
      error: null,
    })
    const res = await lapseFoundingStatus({ spaceId: 'space-1' })
    expect(res).toEqual({ data: { lapsed: true } })
    const patch = updates.find((u) => u.table === 'founding_members')?.patch as Record<string, unknown>
    expect(patch.status).toBe('lapsed')
    // LIVE-2721: the paid terms end, the badge is KEPT.
    expect((patch.meta as { recognition?: { kept_on_lapse_at?: string } }).recognition?.kept_on_lapse_at).toBeTruthy()
    // A Space founder is not a member founder: no profiles write.
    expect(updates.some((u) => u.table === 'profiles')).toBe(false)
  })

  it('a member founder KEEPS profiles.is_founding_member through a lapse (LIVE-2721: the badge is permanent)', async () => {
    maybeSingle.mockResolvedValueOnce({
      data: { id: 'f-10', profile_id: 'p-9', kind: 'member', status: 'active', reserved_at: 'x' },
      error: null,
    })
    const res = await lapseFoundingStatus({ profileId: 'p-9' })
    expect(res).toEqual({ data: { lapsed: true } })
    expect(updates.some((u) => u.table === 'profiles')).toBe(false)
  })

  it('a lapse keeps the meta already on the row (a Founding Year record survives)', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-11', space_id: 'space-9', kind: 'business', status: 'active', meta: { founding_year: { paid_at: 'x' } } },
      error: null,
    })
    await lapseFoundingStatus({ spaceId: 'space-9' })
    const patch = updates.find((u) => u.table === 'founding_members')?.patch as { meta: Record<string, unknown> }
    expect(patch.meta.founding_year).toEqual({ paid_at: 'x' })
  })

  it('a RESERVED spot is not a granted status, so it is left exactly as it is', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-12', space_id: 'space-2', kind: 'business', status: 'reserved', reserved_at: 'x' },
      error: null,
    })
    expect(await lapseFoundingStatus({ spaceId: 'space-2' })).toEqual({ data: { lapsed: false } })
    expect(updates).toEqual([])
  })

  it('NO founding row (a Space that never earned one) writes nothing', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null })
    expect(await lapseFoundingStatus({ spaceId: 'space-3' })).toEqual({ data: { lapsed: false } })
    expect(updates).toEqual([])
  })

  it('re-lapsing an already-lapsed founder is a no-op (idempotent)', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-13', space_id: 'space-4', kind: 'business', status: 'lapsed', reserved_at: 'x' },
      error: null,
    })
    expect(await lapseFoundingStatus({ spaceId: 'space-4' })).toEqual({ data: { lapsed: false } })
    expect(updates).toEqual([])
  })

  it('no subject is a clean refusal, never a table-wide flip', async () => {
    const res = await lapseFoundingStatus({})
    expect('error' in res).toBe(true)
    expect(updates).toEqual([])
  })

  it('NEVER THROWS: a DB failure returns a result, so a badge cannot bounce a settled payment', async () => {
    maybeSingle.mockRejectedValue(new Error('founding_members is unreachable'))
    await expect(lapseFoundingStatus({ spaceId: 'space-5' })).resolves.toBeTruthy()
  })
})

// ── REVOKE: a full refund or a lost chargeback (LIVE-2721) ───────────────────────────────────────

describe('revokeFoundingRecognition', () => {
  it('revokes an ACTIVE Space founder: status lapsed, meta.recognition.revoked_at, the reason and ref', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-20', space_id: 'space-20', kind: 'business', status: 'active', meta: { founding_year: { paid_at: 'x' } } },
      error: null,
    })
    const res = await revokeFoundingRecognition({ spaceId: 'space-20', reason: 'refund', ref: 'ch_1', fromStripe: true })
    expect(res).toEqual({ data: { revoked: true } })
    const patch = updates.find((u) => u.table === 'founding_members')?.patch as { status: string; meta: Record<string, unknown> }
    expect(patch.status).toBe('lapsed')
    expect(patch.meta.recognition).toMatchObject({ revoked_reason: 'refund', revoked_ref: 'ch_1' })
    expect(patch.meta.founding_year).toEqual({ paid_at: 'x' })
  })

  it('revokes a LAPSED founder who kept the badge', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-21', space_id: 'space-21', kind: 'business', status: 'lapsed', meta: { recognition: { kept_on_lapse_at: 'y' } } },
      error: null,
    })
    expect(await revokeFoundingRecognition({ spaceId: 'space-21', reason: 'chargeback', ref: 'dp_1' })).toEqual({ data: { revoked: true } })
  })

  it('a member founder loses profiles.is_founding_member on revocation; a Founders Round buyer keeps it', async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: { id: 'f-22', profile_id: 'p-22', kind: 'member', status: 'active' }, error: null })
      .mockResolvedValueOnce({ data: { meta: {} }, error: null })
    await revokeFoundingRecognition({ profileId: 'p-22', reason: 'refund' })
    expect(updates.find((u) => u.table === 'profiles')?.patch).toEqual({ is_founding_member: false })

    updates.length = 0
    maybeSingle
      .mockResolvedValueOnce({ data: { id: 'f-23', profile_id: 'p-23', kind: 'member', status: 'active' }, error: null })
      .mockResolvedValueOnce({ data: { meta: { founder: { founder_round: true } } }, error: null })
    await revokeFoundingRecognition({ profileId: 'p-23', reason: 'refund' })
    expect(updates.some((u) => u.table === 'profiles')).toBe(false)
  })

  it('IDEMPOTENT: an already-revoked row is left alone (the first reason stands)', async () => {
    maybeSingle.mockResolvedValue({
      data: { id: 'f-24', space_id: 'space-24', kind: 'business', status: 'lapsed', meta: { recognition: { revoked_at: 'z', revoked_reason: 'refund' } } },
      error: null,
    })
    expect(await revokeFoundingRecognition({ spaceId: 'space-24', reason: 'chargeback' })).toEqual({ data: { revoked: false } })
    expect(updates).toEqual([])
  })

  it('a row earned OFF Stripe (cash, comp, owner grant) is never revoked by a Stripe event', async () => {
    for (const meta of [{ method: 'cash' }, { method: 'comp' }, { source: 'owner_grant_2026-10-19' }, { founding_year: { method: 'cash' } }]) {
      maybeSingle.mockResolvedValueOnce({ data: { id: 'f-25', space_id: 'space-25', kind: 'business', status: 'active', meta }, error: null })
      expect(await revokeFoundingRecognition({ spaceId: 'space-25', reason: 'refund', fromStripe: true })).toEqual({ data: { revoked: false } })
    }
    expect(updates).toEqual([])
  })

  it('a RESERVED row, or no row, is left alone', async () => {
    maybeSingle.mockResolvedValueOnce({ data: { id: 'f-26', space_id: 's', kind: 'business', status: 'reserved' }, error: null })
    expect(await revokeFoundingRecognition({ spaceId: 's', reason: 'refund' })).toEqual({ data: { revoked: false } })
    maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await revokeFoundingRecognition({ spaceId: 's', reason: 'refund' })).toEqual({ data: { revoked: false } })
    expect(updates).toEqual([])
  })

  it('NEVER THROWS', async () => {
    maybeSingle.mockRejectedValue(new Error('down'))
    await expect(revokeFoundingRecognition({ spaceId: 's', reason: 'refund' })).resolves.toBeTruthy()
  })
})
