import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-2563: a refunded shop order or donation tells whoever paid (email) and whoever was paid (bell
// and email), once per sale.
const m = vi.hoisted(() => ({
  insert: vi.fn(async (_row: Record<string, unknown>): Promise<{error: null | {code: string}}> => ({ error: null })),
  enqueueEmail: vi.fn(async (_p: Record<string, unknown>, _o?: Record<string, unknown>) => {}),
  suppressed: false,
  rows: new Map<string, Record<string, unknown> | null>(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/email')>()),
  enqueueEmail: (p: Record<string, unknown>, o?: Record<string, unknown>) => m.enqueueEmail(p, o),
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/suppression', () => ({ isSuppressed: async () => m.suppressed }))
vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: async (id: string) => `${id}@example.com` }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      table === 'notifications'
        ? { insert: (row: Record<string, unknown>) => m.insert(row) }
        : { update: (changes: Record<string, unknown>) => {
          let id = ''
          const where = { eq(key: string, value: string) {
            if (key === 'id') id = value
            if (key === 'refund_notice_due') Object.assign(m.rows.get(table + ':' + id)!, changes)
            return where
          } }
          return where
        }, select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: m.rows.get(`${table}:${id}`) ?? null, error: null }) }) }) },
  }),
}))

import { runOrderRefundNotice, notifyDonationRefund, notifyOrderRefund, payerRefundSentence, SALE_REFUND_NOTIFICATION_TYPE, sellerRefundSentence } from './sale-refund-notify'

const mails = () => m.enqueueEmail.mock.calls.map((c) => ({ ...(c[0] as { to: string; subject: string; text: string }), key: (c[1] as { dedupeKey: string }).dedupeKey }))

beforeEach(() => {
  vi.clearAllMocks()
  m.suppressed = false
  m.rows.clear()
  m.rows.set('commerce_orders:o1', {
    id: 'o1', status: 'refunded', refund_notice_due: true,
    owner_kind: 'space',
    owner_profile_id: null,
    owner_space_id: 's1',
    buyer_profile_id: null,
    guest_email: 'guest@example.com',
    amount_cents: 2500,
    currency: 'usd',
    commerce_order_items: [{ title: 'Candle' }, { title: 'Incense' }],
  })
  m.rows.set('space_donations:d1', { id: 'd1', space_id: 's1', donor_profile_id: 'donor', amount_cents: 1000, currency: 'usd' })
  m.rows.set('spaces:s1', { owner_profile_id: 'owner', slug: 'house-of-fates', name: 'House of Fates' })
  m.rows.set('profiles:owner', { display_name: 'Toni' })
  m.rows.set('profiles:donor', { display_name: 'Dana' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the words', () => {
  it('name the sale and the amount, with no dashes', () => {
    const order = payerRefundSentence({ kind: 'order', title: 'Candle', amountLabel: '$25' })
    expect(order).toMatch(/^Your order for Candle was refunded\. \$25 is on its way back/)
    expect(payerRefundSentence({ kind: 'donation', title: 'House of Fates', amountLabel: null })).toMatch(/^Your donation to House of Fates was refunded\. The money is/)
    expect(sellerRefundSentence({ kind: 'order', payerName: null, title: 'Candle', amountLabel: '$25' })).toBe('An order for Candle was refunded ($25)')
    expect(sellerRefundSentence({ kind: 'donation', payerName: 'Dana', title: 'House of Fates', amountLabel: null })).toBe('Dana’s donation to House of Fates was refunded')
    expect(order).not.toMatch(/[–—]/)
  })
})

describe('notifyOrderRefund', () => {
  it('emails a guest buyer and tells the Space owner by bell and email, keyed per order', async () => {
    await notifyOrderRefund('o1')
    const sent = mails()
    expect(sent.map((s) => s.to)).toEqual(['guest@example.com', 'owner@example.com'])
    expect(sent[0].subject).toBe('Your refund for Candle and 1 more')
    expect(sent.map((s) => s.key)).toEqual(['sale-refund-payer:order:o1', 'sale-refund-seller:order:o1'])
    expect(sent[1].text).toContain('/spaces/house-of-fates/settings/shop?tab=orders')
    expect(m.insert).toHaveBeenCalledTimes(1)
    expect(m.insert.mock.calls[0][0]).toMatchObject({ recipient_id: 'owner', type: SALE_REFUND_NOTIFICATION_TYPE, reference_type: 'space', reference_id: 'house-of-fates' })
  })

  it('does not mail a suppressed guest address, and still tells the seller', async () => {
    m.suppressed = true
    await notifyOrderRefund('o1')
    expect(mails().map((s) => s.to)).toEqual(['owner@example.com'])
  })

  it('tells no seller about a refund of Frequency’s own sale', async () => {
    m.rows.set('commerce_orders:o1', { ...m.rows.get('commerce_orders:o1'), owner_kind: 'platform', owner_space_id: null })
    await notifyOrderRefund('o1')
    expect(mails().map((s) => s.to)).toEqual(['guest@example.com'])
    expect(m.insert).not.toHaveBeenCalled()
  })

  it('recovers an interrupted notice with stable keys, then discharges the marker', async () => {
    m.enqueueEmail.mockRejectedValueOnce(Error('offline'))
    await notifyOrderRefund('o1')
    expect(m.rows.get('commerce_orders:o1')?.refund_notice_due).toBe(true)
    const duplicatedBell = { error: { code: '23505' } }
    m.insert.mockResolvedValueOnce(duplicatedBell)
    await runOrderRefundNotice({ orderId: 'o1' })
    expect(m.rows.get('commerce_orders:o1')?.refund_notice_due).toBe(false)
    await runOrderRefundNotice({ orderId: 'o1' })
    expect(mails().map(x => x.key)).toEqual(['sale-refund-payer:order:o1', 'sale-refund-seller:order:o1',
      'sale-refund-payer:order:o1', 'sale-refund-seller:order:o1'])
    expect(m.insert.mock.calls.map(([row]) => row.dedupe_key)).toEqual(['sale-refund-bell:order:o1','sale-refund-bell:order:o1'])
  })

  it('leaves suppressed dispute and partial records quiet on replay', async () => {
    for (const row of [{ status:'paid', refund_notice_due:true }, {status:'refunded', refund_notice_due:false}]) {
      m.rows.set('commerce_orders:o1', { id:'o1', ...row })
      await runOrderRefundNotice({ orderId:'o1' })
    }
    expect(m.enqueueEmail).not.toHaveBeenCalled()
    expect(m.insert).not.toHaveBeenCalled()
  })

  it('stays quiet and does not throw when the order cannot be read', async () => {
    await expect(notifyOrderRefund('missing')).resolves.toBeUndefined()
    expect(m.enqueueEmail).not.toHaveBeenCalled()
  })
})

describe('notifyDonationRefund', () => {
  it('emails the donor and tells the Space owner, naming the donor', async () => {
    await notifyDonationRefund('d1')
    const sent = mails()
    expect(sent.map((s) => s.to)).toEqual(['donor@example.com', 'owner@example.com'])
    expect(sent[0].text).toContain('Your donation to House of Fates was refunded. $10 is on its way back')
    expect(sent.map((s) => s.key)).toEqual(['sale-refund-payer:donation:d1', 'sale-refund-seller:donation:d1'])
    expect(m.insert.mock.calls[0][0]).toMatchObject({ recipient_id: 'owner', body: 'Dana’s donation to House of Fates was refunded ($10)' })
  })
})
