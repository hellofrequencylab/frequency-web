import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'

const m = vi.hoisted(() => ({ enqueue: vi.fn(async (..._a: unknown[]) => ({ enqueued: true })) }))
vi.mock('@/lib/email', async (orig) => ({ ...(await orig<typeof import('@/lib/email')>()), enqueueEmail: m.enqueue }))
import { notifyPlanPaymentFailed } from './plan-payment-failed'

const sub = (over: object = {}) =>
  ({ id: 'sub_1', status: 'past_due', latest_invoice: 'in_1', metadata: { kind: 'space_plan', space_id: 's-1', plan: 'business' }, ...over }) as unknown as Stripe.Subscription
const admin = (email: string | null = 'ada@example.test') => {
  const rows: Record<string, unknown> = { spaces: { name: 'Blue Door', slug: 'blue-door', owner_profile_id: 'p-1' }, profiles: { display_name: 'Ada', auth_user_id: 'u-1' } }
  return {
    from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows[t] }) }) }) }),
    auth: { admin: { getUserById: async () => ({ data: { user: { email } } }) } },
  // eslint-disable-next-line no-restricted-syntax -- a hand-built stand-in for the client the webhook passes
  } as unknown as SupabaseClient
}
beforeEach(() => m.enqueue.mockClear())

describe('a failed Space plan payment', () => {
  it('writes to the owner with the way to fix it, keyed to that invoice', async () => {
    expect(await notifyPlanPaymentFailed(sub(), admin())).toBe(true)
    const [mail, opts] = m.enqueue.mock.calls[0] as unknown as [{ to: string; text: string }, { dedupeKey: string }]
    expect(mail.to).toBe('ada@example.test')
    expect(mail.text).toContain('/spaces/blue-door/settings/billing')
    expect(opts.dedupeKey).toBe('space_plan_failed:sub_1:in_1')
    await notifyPlanPaymentFailed(sub({ latest_invoice: { id: 'in_2' } }), admin())
    expect(m.enqueue.mock.calls[1][1]).toEqual({ dedupeKey: 'space_plan_failed:sub_1:in_2' })
  })

  it('says the plan ended, once, when Stripe has stopped trying', async () => {
    expect(await notifyPlanPaymentFailed(sub({ status: 'unpaid' }), admin())).toBe(true)
    const [mail, opts] = m.enqueue.mock.calls[0] as unknown as [{ text: string }, { dedupeKey: string }]
    expect(mail.text).toContain('is now a free Space')
    expect(mail.text).toContain('Nothing you made was deleted.')
    expect(mail.text).not.toContain('still on for now')
    expect(opts.dedupeKey).toBe('space_plan_ended:sub_1:in_1')
  })

  it('says nothing for a healthy plan or an owner with no address, and never throws into the webhook', async () => {
    expect(await notifyPlanPaymentFailed(sub({ status: 'active' }), admin())).toBe(false)
    expect(await notifyPlanPaymentFailed(sub(), admin(null))).toBe(false)
    expect(m.enqueue).not.toHaveBeenCalled()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.enqueue.mockRejectedValueOnce(new Error('queue down'))
    expect(await notifyPlanPaymentFailed(sub(), admin())).toBe(false)
  })
})
