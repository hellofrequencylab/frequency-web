import { describe, expect, it, vi, beforeEach } from 'vitest'

const rows: Record<string, { data: unknown[] | null; error: unknown }> = {}
const crew = vi.fn()
vi.mock('./store', () => ({ isCrewMember: () => crew() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => {
      const q = { select: () => q, eq: () => q, then: (r: (v: unknown) => unknown) => Promise.resolve(rows[t] ?? { data: [], error: null }).then(r) }
      return q
    },
  }),
}))

import { readPrintFacts } from './print-store'

beforeEach(() => {
  for (const k of Object.keys(rows)) delete rows[k]
  crew.mockReset().mockResolvedValue(true)
})

describe('readPrintFacts', () => {
  it('sums dues, reads the badge, the top owned plan and live prints', async () => {
    rows.financial_transactions = { data: [{ amount_cents: 1000 }, { amount_cents: 999 }], error: null }
    rows.founding_members = { data: [{ status: 'lapsed', meta: { recognition: { kept_on_lapse_at: '2026-12-01T00:00:00Z' } } }], error: null }
    rows.spaces = { data: [{ plan: 'free' }, { plan: 'business' }], error: null }
    rows.member_card_prints = {
      data: [
        { design: 'founder', reason: 'first', status: 'shipped' },
        { design: 'founder', reason: 'replacement', status: 'cancelled' },
        { design: 'business', reason: 'regulars', status: 'requested' },
      ],
      error: null,
    }
    expect(await readPrintFacts('p1')).toEqual({
      crew: true,
      crewDuesCents: 1999,
      founder: true,
      ownerPlan: 'business',
      printed: [{ design: 'founder', reason: 'first' }],
    })
  })
  it('a revoked badge is not a Founder', async () => {
    rows.founding_members = { data: [{ status: 'active', meta: { recognition: { revoked_at: '2026-12-03T00:00:00Z' } } }], error: null }
    expect((await readPrintFacts('p1')).founder).toBe(false)
  })
  it('fails safe to no card on a read error', async () => {
    rows.financial_transactions = { data: null, error: { message: 'boom' } }
    expect(await readPrintFacts('p1')).toEqual({ crew: false, crewDuesCents: 0, founder: false, ownerPlan: null, printed: [] })
  })
})
