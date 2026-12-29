import { beforeEach, describe, expect, it, vi } from 'vitest'

// The health-line settle has no settlement lease, so a webhook redelivery must never run delivery a
// second time while the first settle is still going (it would issue a second set of gift card codes).

const { deliver, receipts } = vi.hoisted(() => ({ deliver: vi.fn(async () => []), receipts: vi.fn(async () => undefined) }))
let flipped: Record<string, unknown>[] = []
let replay: Record<string, unknown> | null = null

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async () => ({ error: null }),
    from: () => {
      let updating = false
      const q: Record<string, unknown> = {
        update: () => { updating = true; return q },
        select: () => (updating ? Promise.resolve({ data: flipped, error: null }) : q),
        eq: () => q,
        in: () => q,
        maybeSingle: async () => ({ data: replay, error: null }),
        then: (r: (x: unknown) => void) => r({ data: [], error: null }),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/finance/record', () => ({ recordFinancialTransaction: async () => undefined }))
vi.mock('./order-receipt', () => ({ sendOrderReceipts: receipts }))
vi.mock('./digital-delivery', () => ({ deliverDigitalOrder: deliver }))
vi.mock('./cart-checkout-flag', () => ({ cartCheckoutEnabled: () => false }))
vi.mock('./cart-store', () => ({ takePaidOutOfStoredCart: async () => undefined }))

import { settleHealthLineOrder } from './health-settle'

const row = {
  id: 'o1', owner_kind: 'space', owner_profile_id: null, owner_space_id: 's1', entity_id: 'e1', amount_cents: 4200,
  platform_fee_cents: 0, buyer_profile_id: 'b1', currency: 'usd', status: 'paid', paid_at: new Date().toISOString(), metadata: {},
}
const input = { orderId: 'o1', provider: 'opennode' as const, txnId: 't1', paidCents: 4200 }

beforeEach(() => {
  deliver.mockClear()
  receipts.mockClear()
  flipped = []
  replay = null
})

describe('settleHealthLineOrder fence', () => {
  it('the first settle delivers and sends receipts', async () => {
    flipped = [row]
    expect(await settleHealthLineOrder(input)).toBe(true)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(receipts).toHaveBeenCalledTimes(1)
  })

  it('a redelivery after a finished settle does nothing', async () => {
    replay = { ...row, metadata: { health_settled: true } }
    expect(await settleHealthLineOrder(input)).toBe(true)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('a redelivery while the first settle may still be running retries later instead of delivering', async () => {
    replay = { ...row }
    await expect(settleHealthLineOrder(input)).rejects.toThrow(/in progress/)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('a redelivery long after an unfinished settle resumes it', async () => {
    replay = { ...row, paid_at: new Date(Date.now() - 20 * 60_000).toISOString() }
    expect(await settleHealthLineOrder(input)).toBe(true)
    expect(deliver).toHaveBeenCalledTimes(1)
  })
})
