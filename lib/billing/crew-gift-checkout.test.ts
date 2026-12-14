// LIVE-3814 (owner card 2026-12-14, "Their pick, once or monthly"): a one-time Crew gift is a payment-mode
// session under the Crew Product at the giver's amount, carrying a kind so the member-entitlement allowlist
// (mode subscription AND no kind, SCAN-541) can never read it as Crew.
import { describe, it, expect, vi, beforeEach } from 'vitest'

type Result = { data: unknown; error: { message: string } | null }

const state = vi.hoisted(() => {
  let result: Result = { data: null, error: null }
  return {
    get result() {
      return result
    },
    set(r: Result) {
      result = r
    },
  }
})

const stripeFake = vi.hoisted(() => ({
  checkout: { sessions: { create: vi.fn() } },
  billingPortal: { sessions: { create: vi.fn() } },
}))

vi.mock('./stripe', () => ({ stripe: stripeFake, appUrl: () => 'https://app.test' }))
vi.mock('./portal-config', () => ({ portalConfigurationId: async () => 'bpc_test' }))
vi.mock('@/lib/finance/record', () => ({
  recordFinancialTransaction: vi.fn(async () => {}),
  ENTITY_ID: { foundation: 'ent-foundation' },
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      from: () => b,
      select: () => b,
      eq: () => b,
      maybeSingle: () => Promise.resolve(state.result),
    }
    return b
  },
}))

import { createCrewGiftCheckout, CREW_GIFT_KIND } from './crew-gift-checkout'

beforeEach(() => {
  state.set({ data: { stripe_customer_id: 'cus_1' }, error: null })
  stripeFake.checkout.sessions.create.mockReset()
  stripeFake.checkout.sessions.create.mockResolvedValue({ id: 'cs_g', url: 'https://stripe.test/cs_g' })
  vi.spyOn(console, 'error').mockImplementation(() => {}).mockClear()
})

describe('createCrewGiftCheckout', () => {
  it('mints a one-time payment at the chosen amount, never a subscription, and never a kind-less session', async () => {
    const out = await createCrewGiftCheckout({ profileId: 'm1', email: 'm@example.test', amountCents: 1000 })
    expect(out?.url).toBe('https://stripe.test/cs_g')
    const params = stripeFake.checkout.sessions.create.mock.calls[0]![0]
    expect(params.mode).toBe('payment')
    expect(params.line_items[0].price_data.unit_amount).toBe(1000)
    expect(params.line_items[0].price_data.recurring).toBeUndefined()
    expect(params.metadata.kind).toBe(CREW_GIFT_KIND)
    expect(params.payment_intent_data.metadata.kind).toBe(CREW_GIFT_KIND)
    expect(params.payment_intent_data.receipt_email).toBe('m@example.test')
    expect(params.customer).toBe('cus_1')
    expect(params.success_url).toBe('https://app.test/upgrade?gift=thanks')
  })

  it('refuses an unusable amount rather than charging a fallback', async () => {
    expect(await createCrewGiftCheckout({ profileId: 'm1', amountCents: 0 })).toBeNull()
    expect(await createCrewGiftCheckout({ profileId: 'm1', amountCents: Number.NaN })).toBeNull()
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
  })

  it('fails closed when the customer id cannot be read (SCAN-539)', async () => {
    state.set({ data: null, error: { message: 'boom' } })
    expect(await createCrewGiftCheckout({ profileId: 'm1', amountCents: 1000 })).toBeNull()
    expect(stripeFake.checkout.sessions.create).not.toHaveBeenCalled()
  })
})

describe('recordCrewGiftFromSession', () => {
  it('books a paid gift once as Crew dues, and ignores every other session', async () => {
    const { recordFinancialTransaction } = await import('@/lib/finance/record')
    const { recordCrewGiftFromSession } = await import('./crew-gift-checkout')
    const rec = vi.mocked(recordFinancialTransaction)
    rec.mockClear()
    const base = { id: 'cs_g', mode: 'payment', payment_status: 'paid', amount_total: 1000, currency: 'usd', payment_intent: 'pi_1' }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await recordCrewGiftFromSession({ ...base, metadata: { kind: CREW_GIFT_KIND, profile_id: 'm1' } } as any)
    expect(rec).toHaveBeenCalledTimes(1)
    expect(rec.mock.calls[0]![0]).toMatchObject({ revenueType: 'dues', amountCents: 1000, profileId: 'm1', idempotencyKey: 'checkout:cs_g' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await recordCrewGiftFromSession({ ...base, metadata: { kind: 'tip' } } as any)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await recordCrewGiftFromSession({ ...base, payment_status: 'unpaid', metadata: { kind: CREW_GIFT_KIND } } as any)
    expect(rec).toHaveBeenCalledTimes(1)
  })
})
