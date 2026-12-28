import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-071: approving a dispute moves money only when payments are LIVE (a Stripe key AND
// host_payouts_enabled), and two operators approving one dispute at once refund it once. Aikido AI code
// audit 2026-12-28, split from SEC-061. The dispute store is faked as one row, so the claim really is
// compare-and-set: the second approval finds the row already out of the queue.

const h = vi.hoisted(() => ({
  live: true,
  dispute: { status: 'open' as string, note: null as string | null },
  order: { orderId: 'order-1', ownerKind: 'platform', status: 'paid' } as { orderId: string; ownerKind: string; status: string } | null,
  refunds: [] as string[],
  refundError: null as string | null,
}))

vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: () => {} }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'staff-1', webRole: 'admin' }) }))
vi.mock('@/lib/admin/guard', () => ({ authorizeAction: async () => undefined }))
vi.mock('@/lib/billing/connect', () => ({ payoutsLive: async () => h.live }))
vi.mock('@/lib/commerce/checkout', () => ({
  refundCommerceOrder: async (id: string) => {
    if (h.refundError) return { error: h.refundError }
    h.refunds.push(id)
    return { ok: true }
  },
}))
vi.mock('@/lib/commerce/disputes', () => ({
  setDisputeStatus: async () => {},
  orderForDispute: async () => h.order,
  claimDisputeResolution: async (_id: string, status: string, opts: { resolutionNote?: string | null }) => {
    if (h.dispute.status !== 'open' && h.dispute.status !== 'reviewing') return false
    h.dispute = { status, note: opts.resolutionNote ?? null }
    return true
  },
  releaseDisputeClaim: async () => {
    if (h.dispute.status === 'resolved_refund') h.dispute = { status: 'reviewing', note: null }
  },
}))

const { resolveDisputeAction } = await import('./actions')

beforeEach(() => {
  h.live = true
  h.dispute = { status: 'open', note: null }
  h.order = { orderId: 'order-1', ownerKind: 'platform', status: 'paid' }
  h.refunds = []
  h.refundError = null
})

describe('resolveDisputeAction (SEC-071)', () => {
  it('refunds once when payments are live', async () => {
    await resolveDisputeAction('d-1', 'refund')
    expect(h.refunds).toEqual(['order-1'])
    expect(h.dispute.status).toBe('resolved_refund')
  })

  it('moves no money when payments are turned off, and still closes the dispute', async () => {
    h.live = false
    await resolveDisputeAction('d-1', 'refund')
    expect(h.refunds).toEqual([])
    expect(h.dispute).toEqual({ status: 'resolved_refund', note: 'Approved. No payment was moved (payments are turned off).' })
  })

  it('a second approval of the same dispute refunds nothing', async () => {
    await resolveDisputeAction('d-1', 'refund')
    await expect(resolveDisputeAction('d-1', 'refund')).rejects.toThrow(/already resolved/)
    expect(h.refunds).toEqual(['order-1'])
  })

  it('a refund that fails puts the dispute back in the queue', async () => {
    h.refundError = 'card_declined'
    await expect(resolveDisputeAction('d-1', 'refund')).rejects.toThrow('card_declined')
    expect(h.dispute.status).toBe('reviewing')
  })

  it('a decline after an approval changes nothing', async () => {
    await resolveDisputeAction('d-1', 'refund')
    await expect(resolveDisputeAction('d-1', 'deny')).rejects.toThrow(/already resolved/)
    expect(h.dispute.status).toBe('resolved_refund')
  })
})
