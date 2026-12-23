import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'

// How a chargeback ended (LIVE-4675): each seller hears once, about their own money, on won and on lost.
type Row = Record<string, unknown>
const m = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  bells: [] as Record<string, unknown>[],
  mail: [] as { to: string; subject: string; text: string; html: string }[],
  mailKeys: new Set<string>(),
  noEmailFor: '',
  client: (() => null) as () => never,
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/email', async (orig) => ({
  ...(await orig<typeof import('@/lib/email')>()),
  enqueueEmail: async (p: { to: string; subject: string; text: string; html: string }, o: { dedupeKey: string }) => {
    if (p.to.startsWith(m.noEmailFor || '\0')) throw new Error('queue down')
    if (m.mailKeys.has(o.dedupeKey)) return { enqueued: false }
    m.mailKeys.add(o.dedupeKey)
    m.mail.push(p)
    return { enqueued: true }
  },
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: async (id: string) => `${id}@example.com` }))
vi.mock('@/lib/supabase/admin', () => {
  m.client = () => (({
    from: (table: string) => {
      const filters: ((r: Row) => boolean)[] = []
      const hit = () => (m.tables[table] ?? []).filter((r) => filters.every((f) => f(r)))
      const q = {
        select: () => q, limit: () => q, in: () => q,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q },
        maybeSingle: async () => ({ data: hit()[0] ?? null, error: null }),
        then: (done: (r: unknown) => unknown) => Promise.resolve({ data: hit(), error: null }).then(done),
        insert: async (rows: Row | Row[]) => {
          for (const r of Array.isArray(rows) ? rows : [rows]) {
            if (r.dedupe_key && m.bells.some((b) => b.dedupe_key === r.dedupe_key)) return { error: { code: '23505', message: 'duplicate' } }
            m.bells.push(r)
          }
          return { error: null }
        },
      }
      return q
    },
  }) as never)
  return { createAdminClient: m.client }
})

import { notifyChargeDisputeClosed as closed, sellerDisputeClosedLine } from './dispute-closed-notify'
import { notifyChargeDisputeOpened } from './dispute-notify'

const notifyChargeDisputeClosed = (d: Stripe.Dispute) => closed(d, m.client())
const dispute = (status: string, over: Row = {}) =>
  ({ id: 'dp_1', status, amount: 4400, currency: 'usd', payment_intent: 'pi_1', ...over }) as unknown as Stripe.Dispute
const share = (space: string, gross: number, fee = 0) =>
  ({ owner_kind: 'space', owner_profile_id: null, owner_space_id: space, stripe_account_id: `acct_${space}`, gross_cents: gross, platform_fee_cents: fee })
const item = (title: string, space: string) => ({ title, commerce_products: { owner_kind: 'space', owner_profile_id: null, owner_space_id: space } })
const sharedOrder = (over: Row = {}) => ({
  stripe_payment_intent_id: 'pi_1', owner_profile_id: null, owner_space_id: null, funds_flow: 'separate', amount_cents: 4000,
  metadata: { split: [share('clay', 3000, 300), share('wax', 1000)] }, commerce_order_items: [item('Blue Bowl', 'clay'), item('Tall Candle', 'wax')], ...over,
})
const bellFor = (id: string) => m.bells.filter((b) => b.recipient_id === id).map((b) => String(b.body))
const mailFor = (id: string) => m.mail.filter((e) => e.to === `${id}@example.com`)

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(m, { bells: [], mail: [], mailKeys: new Set(), noEmailFor: '' })
  m.tables = {
    profiles: [{ id: 'staff-1', is_active: true }],
    spaces: [
      { id: 'clay', owner_profile_id: 'cleo', slug: 'clay-room', name: 'Clay Room' },
      { id: 'wax', owner_profile_id: 'walt', slug: 'wax-works', name: 'Wax Works' },
    ],
  }
})

describe('one seller', () => {
  beforeEach(() => {
    m.tables.event_tickets = [{ stripe_payment_intent_id: 'pi_1', event_id: 'e1' }]
    m.tables.events = [{ id: 'e1', title: 'Night Market', host_id: 'x', host_space_id: 'clay' }]
  })

  it('hears that they won and kept the money', async () => {
    await notifyChargeDisputeClosed(dispute('won'))
    expect(bellFor('cleo')).toEqual(['The bank decided in your favor on the $44 dispute on your ticket sale "Night Market". You keep the money, and nothing was taken from your payouts.'])
    expect(mailFor('cleo')[0].subject).toBe('You won the $44 dispute')
    expect(mailFor('cleo')[0].text).toContain('/spaces/clay-room/settings/shop?tab=orders')
  })

  it('hears that they lost, what comes back out, and what we cover', async () => {
    await notifyChargeDisputeClosed(dispute('lost'))
    expect(bellFor('cleo')[0]).toContain('What you were paid for it comes back out of your payouts. We return our fee on it and cover the bank’s dispute fee.')
    expect(mailFor('cleo')).toHaveLength(1)
  })

  it('hears once, however often Stripe says it', async () => {
    await Promise.all([notifyChargeDisputeClosed(dispute('lost')), notifyChargeDisputeClosed(dispute('lost'))])
    await notifyChargeDisputeClosed(dispute('lost'))
    expect([m.bells.length, m.mail.length]).toEqual([1, 1])
    await notifyChargeDisputeClosed(dispute('lost', { id: 'dp_2' }))
    expect([m.bells.length, m.mail.length]).toEqual([2, 2])
  })

  it('hears nothing for a dispute that is still open or was only an inquiry', async () => {
    for (const status of ['needs_response', 'under_review', 'warning_closed']) await notifyChargeDisputeClosed(dispute(status))
    expect([m.bells, m.mail]).toEqual([[], []])
  })
})

describe('several sellers on one payment', () => {
  it.each(['opened', 'won', 'lost'])('%s: each reads their own part and nothing about the other', async (when) => {
    m.tables.commerce_orders = [sharedOrder()]
    // A dispute for half the payment: each seller's part is half of what they sold.
    const d = dispute(when === 'opened' ? 'needs_response' : when, { amount: 2000 })
    await (when === 'opened' ? notifyChargeDisputeOpened(d) : notifyChargeDisputeClosed(d))
    const read = (id: string) => [...bellFor(id), ...mailFor(id).flatMap((e) => [e.subject, e.text, e.html])].join('\n')
    expect(bellFor('cleo')).toHaveLength(1)
    expect(mailFor('walt')).toHaveLength(1)
    expect(read('cleo')).toContain('includes your order "Blue Bowl". Your part is $15.')
    expect(read('walt')).toContain('includes your order "Tall Candle". Your part is $5.')
    expect(read('cleo')).not.toMatch(/Candle|Wax|wax|walt|\$5\b|\$20/)
    expect(read('walt')).not.toMatch(/Bowl|Clay|clay|cleo|\$15|\$20/)
  })

  it('a shared ticket tells each Collaborator Space about the event and its own share', async () => {
    m.tables.event_tickets = [{ stripe_payment_intent_id: 'pi_1', event_id: 'e1' }]
    m.tables.events = [{ id: 'e1', title: 'Night Market', host_id: 'x', host_space_id: 'clay' }]
    m.tables.commerce_orders = [sharedOrder({ commerce_order_items: [] })]
    await notifyChargeDisputeClosed(dispute('lost', { amount: 4000 }))
    expect(bellFor('cleo')[0]).toContain('your ticket sale "Night Market". Your part is $30.')
    expect(bellFor('walt')[0]).toContain('your ticket sale "Night Market". Your part is $10.')
  })

  it('an item whose product is gone is just "Order", never the other seller’s item', async () => {
    m.tables.commerce_orders = [sharedOrder({ commerce_order_items: [{ title: 'Blue Bowl', commerce_products: null }, item('Tall Candle', 'wax')] })]
    await notifyChargeDisputeClosed(dispute('won', { amount: 4000 }))
    expect(bellFor('cleo')[0]).toContain('your order "Order"')
  })

  it('one seller we cannot email does not silence the next', async () => {
    m.tables.commerce_orders = [sharedOrder()]
    m.noEmailFor = 'cleo'
    await notifyChargeDisputeClosed(dispute('lost', { amount: 4000 }))
    expect(mailFor('walt')).toHaveLength(1)
  })

  it('tells nobody when the shares do not add up, and says so in the log', async () => {
    m.tables.commerce_orders = [sharedOrder({ amount_cents: 9999 })]
    await notifyChargeDisputeClosed(dispute('lost'))
    expect(m.bells).toEqual([])
    expect(console.error).toHaveBeenCalled()
  })
})

it('uses plain words with no long dashes, and never throws', async () => {
  for (const won of [true, false]) for (const part of [true, false]) {
    expect(sellerDisputeClosedLine({ won, part, amountLabel: '$44', kind: 'donation', title: 'House' })).not.toMatch(/[–—]/)
  }
  await expect(notifyChargeDisputeClosed(null as unknown as Stripe.Dispute)).resolves.toBeUndefined()
})
