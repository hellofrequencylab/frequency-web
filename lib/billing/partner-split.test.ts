import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-2667: through Dec 31, a Space plan or course payment splits 50/50 after Stripe's fee between
// the two partners' payout accounts, a refund or chargeback moves each half back, and a partner whose
// account is not ready waits for the cron.
const m = vi.hoisted(() => ({
  pi: null as Record<string, unknown> | null,
  disputes: [] as { balance_transactions: { net: number }[] }[],
  transfers: [] as { id: string; amount: number; amount_reversed: number; created: number; destination: string }[],
  accounts: {} as Record<string, string>,
  creates: [] as { params: Record<string, unknown>; key: string }[],
  reversals: [] as { id: string; amount: number }[],
  inserts: [] as Record<string, unknown>[],
  emails: [] as Record<string, unknown>[],
  paused: false,
}))

const PROFILE_ACCOUNT: Record<string, string> = {
  'c1d40f58-318b-4c7b-a331-21788d632fc9': 'acct_daniel',
  '61579d99-a450-4e47-9f03-52ff5bb5ed99': 'acct_feargal',
}

vi.mock('server-only', () => ({}))
vi.mock('@/lib/env/string', () => ({ envFlag: () => m.paused }))
vi.mock('@/lib/email', () => ({
  enqueueEmail: async (p: Record<string, unknown>) => {
    m.emails.push(p)
  },
  emailShell: (s: string) => s,
  EMAIL_INK: '',
  EMAIL_MUTED: '',
  EMAIL_P: '',
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: async (id: string) => `${id}@example.com` }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let id = ''
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.eq = (_c: string, v: string) => {
        id = v
        return b
      }
      b.maybeSingle = async () => ({
        data: table === 'profiles' ? { stripe_account_id: PROFILE_ACCOUNT[id] ?? null } : { name: 'Temple' },
        error: null,
      })
      b.insert = async (row: Record<string, unknown>) => {
        m.inserts.push(row)
        return { error: null }
      }
      return b
    },
  }),
}))
vi.mock('@/lib/billing/stripe', () => ({
  stripe: {
    paymentIntents: {
      retrieve: async () => m.pi,
      update: async (_id: string, p: { metadata: Record<string, string> }) => {
        m.pi = { ...m.pi, metadata: { ...((m.pi?.metadata as Record<string, string>) ?? {}), ...p.metadata } }
        return m.pi
      },
      search: async () => ({ data: m.pi ? [m.pi] : [] }),
    },
    disputes: { list: async () => ({ data: m.disputes }) },
    accounts: { retrieve: async (id: string) => ({ capabilities: { transfers: m.accounts[id] ?? 'inactive' } }) },
    transfers: {
      list: async (p: { destination: string }) => ({ data: m.transfers.filter((t) => t.destination === p.destination) }),
      create: async (params: Record<string, unknown>, opts: { idempotencyKey: string }) => {
        m.creates.push({ params, key: opts.idempotencyKey })
        const t = { id: `tr_${m.transfers.length + 1}`, amount: params.amount as number, amount_reversed: 0, created: m.transfers.length + 1, destination: params.destination as string }
        m.transfers.push(t)
        return t
      },
      createReversal: async (id: string, p: { amount: number }) => {
        m.reversals.push({ id, amount: p.amount })
        const t = m.transfers.find((x) => x.id === id)
        if (t) t.amount_reversed += p.amount
        return {}
      },
    },
    invoicePayments: { list: async () => ({ data: [{ payment: { payment_intent: 'pi_1' } }] }) },
  },
}))

import {
  inPartnerSplitWindow,
  partnerShareCents,
  planPartnerMove,
  partnerPayoutLine,
  settlePartnerSplit,
  partnerSplitFromInvoice,
  partnerSplitFromSession,
  reconcilePartnerSplits,
} from './partner-split'
import type Stripe from 'stripe'

const DEC_10 = Date.parse('2026-12-10T18:00:00Z') / 1000

function payment(over: { created?: number; tagged?: boolean; refunded?: number } = {}) {
  m.pi = {
    id: 'pi_1',
    status: 'succeeded',
    created: over.created ?? DEC_10,
    metadata: over.tagged ? { partner_split: '1', partner_split_label: "Temple's Founding Year" } : {},
    latest_charge: {
      id: 'ch_1',
      status: 'succeeded',
      amount_refunded: over.refunded ?? 0,
      balance_transaction: { net: 96119, currency: 'usd' }, // $990 less 2.9% + 30c
    },
  }
}

beforeEach(() => {
  m.pi = null
  m.disputes = []
  m.transfers = []
  m.accounts = { acct_daniel: 'active', acct_feargal: 'active' }
  m.creates = []
  m.reversals = []
  m.inserts = []
  m.emails = []
  m.paused = false
})

describe('the pure rules', () => {
  it('splits only payments made from the ask through Dec 31 Pacific', () => {
    expect(inPartnerSplitWindow(DEC_10)).toBe(true)
    expect(inPartnerSplitWindow(Date.parse('2026-12-01T12:00:00Z') / 1000)).toBe(false)
    expect(inPartnerSplitWindow(Date.parse('2027-01-01T07:59:59Z') / 1000)).toBe(true)
    expect(inPartnerSplitWindow(Date.parse('2027-01-01T08:00:00Z') / 1000)).toBe(false)
  })

  it('halves the net after fees, refunds and disputes, odd cent to the platform, never below zero', () => {
    expect(partnerShareCents({ chargeNetCents: 96119, refundedCents: 0, disputeNetCents: 0 })).toBe(48059)
    expect(partnerShareCents({ chargeNetCents: 96119, refundedCents: 99000, disputeNetCents: 0 })).toBe(0)
    expect(partnerShareCents({ chargeNetCents: 96119, refundedCents: 0, disputeNetCents: -100500 })).toBe(0)
  })

  it('tops up, holds, or reverses newest first', () => {
    expect(planPartnerMove(500, [])).toEqual({ kind: 'transfer', cents: 500 })
    expect(planPartnerMove(500, [{ id: 'a', amount: 500, amount_reversed: 0, created: 1 }])).toEqual({ kind: 'none' })
    expect(
      planPartnerMove(100, [
        { id: 'a', amount: 300, amount_reversed: 0, created: 1 },
        { id: 'b', amount: 200, amount_reversed: 0, created: 2 },
      ]),
    ).toEqual({ kind: 'reverse', reversals: [{ transferId: 'b', cents: 200 }, { transferId: 'a', cents: 200 }] })
  })

  it('reads plainly, with no em dash', () => {
    const line = partnerPayoutLine('$480.59', "Temple's Founding Year")
    expect(line).toBe("Your half just landed: $480.59 from Temple's Founding Year. It goes to your bank on your usual Stripe payout schedule.")
    expect(line).not.toContain('—')
  })
})

describe('settlePartnerSplit', () => {
  it('pays each partner half the net from the charge, and tells them', async () => {
    payment({ tagged: true })
    const r = await settlePartnerSplit('pi_1')
    expect(r.status).toBe('settled')
    expect(m.creates.map((c) => [c.params.destination, c.params.amount, c.params.source_transaction, c.params.transfer_group])).toEqual([
      ['acct_daniel', 48059, 'ch_1', 'psplit_pi_1'],
      ['acct_feargal', 48059, 'ch_1', 'psplit_pi_1'],
    ])
    expect(m.inserts.map((i) => i.type)).toEqual(['partner_payout', 'partner_payout'])
    expect(m.emails).toHaveLength(2)
  })

  it('is a no-op the second time', async () => {
    payment({ tagged: true })
    await settlePartnerSplit('pi_1')
    await settlePartnerSplit('pi_1')
    expect(m.creates).toHaveLength(2)
    expect(m.reversals).toHaveLength(0)
  })

  it('leaves an untagged payment alone', async () => {
    payment()
    expect((await settlePartnerSplit('pi_1')).status).toBe('not_tagged')
    expect(m.creates).toHaveLength(0)
  })

  it('queues a partner whose account is not ready, then pays them on the cron pass once it is', async () => {
    payment({ tagged: true })
    m.accounts.acct_feargal = 'pending'
    const first = await settlePartnerSplit('pi_1')
    expect(first.waiting).toEqual(['feargal'])
    expect(m.creates).toHaveLength(1)
    m.accounts.acct_feargal = 'active'
    const pass = await reconcilePartnerSplits({ limit: 100, nowMs: Date.parse('2026-12-11T00:00:00Z') })
    expect(pass).toEqual({ checked: 1, waiting: 0, failed: 0 })
    expect(m.creates.map((c) => c.params.destination)).toEqual(['acct_daniel', 'acct_feargal'])
  })

  it('takes each half back on a refund', async () => {
    payment({ tagged: true })
    await settlePartnerSplit('pi_1')
    ;(m.pi!.latest_charge as { amount_refunded: number }).amount_refunded = 99000
    await settlePartnerSplit('pi_1')
    expect(m.reversals).toEqual([
      { id: 'tr_1', amount: 48059 },
      { id: 'tr_2', amount: 48059 },
    ])
  })

  it('takes each half back on a chargeback and pays it out again when the dispute is won', async () => {
    payment({ tagged: true })
    await settlePartnerSplit('pi_1')
    m.disputes = [{ balance_transactions: [{ net: -100500 }] }]
    await settlePartnerSplit('pi_1')
    expect(m.reversals.map((r) => r.amount)).toEqual([48059, 48059])
    m.disputes = [{ balance_transactions: [{ net: -100500 }, { net: 99000 }] }]
    await settlePartnerSplit('pi_1')
    // net = 96119 - 1500 (the dispute fee Stripe keeps) = 94619, so 47309 each
    expect(m.creates.slice(2).map((c) => c.params.amount)).toEqual([47309, 47309])
  })

  it('does nothing while paused', async () => {
    payment({ tagged: true })
    m.paused = true
    expect((await settlePartnerSplit('pi_1')).status).toBe('paused')
    expect(m.creates).toHaveLength(0)
  })
})

describe('what joins the split', () => {
  it('tags and pays a paid Space plan invoice in the window', async () => {
    payment()
    await partnerSplitFromInvoice({
      id: 'in_1',
      amount_paid: 99000,
      parent: { subscription_details: { metadata: { kind: 'space_plan', space_id: 's1', plan: 'collective', founding_year: 'prepay' } } },
    } as unknown as Stripe.Invoice)
    expect((m.pi!.metadata as Record<string, string>).partner_split).toBe('1')
    expect((m.pi!.metadata as Record<string, string>).partner_split_label).toBe("Temple's Founding Year")
    expect(m.creates).toHaveLength(2)
  })

  it('leaves a Space membership invoice (a Space selling to its members) alone', async () => {
    payment()
    await partnerSplitFromInvoice({
      id: 'in_1',
      amount_paid: 2000,
      parent: { subscription_details: { metadata: { kind: 'space_membership' } } },
    } as unknown as Stripe.Invoice)
    expect(m.creates).toHaveLength(0)
  })

  it('leaves a payment after the Dec 31 cutoff alone', async () => {
    payment({ created: Date.parse('2027-01-02T00:00:00Z') / 1000 })
    await partnerSplitFromInvoice({
      id: 'in_1',
      amount_paid: 49000,
      parent: { subscription_details: { metadata: { kind: 'space_plan', plan: 'business' } } },
    } as unknown as Stripe.Invoice)
    expect(m.creates).toHaveLength(0)
  })

  it('splits a course Payment Link session', async () => {
    payment()
    await partnerSplitFromSession({
      mode: 'payment',
      payment_status: 'paid',
      payment_intent: 'pi_1',
      metadata: { partner_split: '1' },
    } as unknown as Stripe.Checkout.Session)
    expect((m.pi!.metadata as Record<string, string>).partner_split_label).toBe('The Business of Community')
    expect(m.creates).toHaveLength(2)
  })
})
