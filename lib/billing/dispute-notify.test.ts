import { beforeEach, describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'

// LIVE-2552: an opened chargeback tells staff (a bell that opens the payment finder) and the seller
// (a bell and an email), for a ticket, a donation or an order, and never throws.
const m = vi.hoisted(() => ({
  inserts: [] as Record<string, unknown>[],
  enqueueEmail: vi.fn(async (_p: Record<string, unknown>, _o?: Record<string, unknown>) => {}),
  rows: {} as Record<string, unknown>,
  staff: [{ id: 'staff-1' }] as { id: string }[],
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/email')>()),
  enqueueEmail: (p: Record<string, unknown>, o?: Record<string, unknown>) => m.enqueueEmail(p, o),
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true }) }))
vi.mock('@/lib/profiles/account-email', () => ({ profileAccountEmail: async (id: string) => `${id}@example.com` }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const b: Record<string, unknown> = {}
      for (const op of ['select', 'eq', 'in', 'limit']) b[op] = () => b
      b.maybeSingle = async () => ({ data: m.rows[table] ?? null, error: null })
      b.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'profiles' ? m.staff : [], error: null })
      b.insert = async (rows: Record<string, unknown> | Record<string, unknown>[]) => {
        m.inserts.push(...(Array.isArray(rows) ? rows : [rows]))
        return { error: null }
      }
      return b
    },
  }),
}))

import { notifyDisputeReversalStuck, notifyChargeDisputeOpened, sellerDisputeLine, staffDisputeLine, DISPUTE_NOTIFICATION_TYPE } from './dispute-notify'

const dispute = (over: Record<string, unknown> = {}) =>
  ({ id: 'dp_1', amount: 4400, currency: 'usd', payment_intent: 'pi_1', ...over }) as unknown as Stripe.Dispute

beforeEach(() => {
  vi.clearAllMocks()
  m.inserts.length = 0
  m.rows = {}
  m.staff = [{ id: 'staff-1' }]
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the words', () => {
  it('name the amount and the sale, with no em or en dashes', () => {
    const staff = staffDisputeLine({ amountLabel: '$44', kind: 'ticket', title: 'Hypnotic Sound', spaceName: 'House of Fates' })
    expect(staff).toBe('A bank disputed $44 on the ticket sale "Hypnotic Sound" (House of Fates). Answer it in Stripe before the deadline.')
    expect(staffDisputeLine({ amountLabel: '$44', kind: null, title: null, spaceName: null })).toContain('a charge with no matching sale')
    const seller = sellerDisputeLine({ amountLabel: '$44', kind: 'donation', title: 'House of Fates' })
    expect(seller).toContain('disputed $44 on your donation "House of Fates"')
    expect(`${staff}${seller}`).not.toMatch(/[–—]/)
  })
})

describe('what a loss costs the seller (LIVE-4671, LIVE-4674)', () => {
  it('is said on an order, a ticket and a gift', () => {
    const line = (kind: 'order' | 'ticket' | 'donation') => sellerDisputeLine({ amountLabel: '$44', kind, title: 'Candle' })
    for (const kind of ['order', 'ticket', 'donation'] as const) {
      expect(line(kind)).toContain('we take back what you were paid for that amount. We return our fee on it')
      expect(line(kind)).not.toMatch(/[–—]/)
    }
  })

  it('tells staff when the seller’s share will not come back, and says so when nobody was told', async () => {
    const stuck = { disputeId: 'dp_1', paymentIntentId: 'pi_1', disputedCents: 4400, currency: 'usd' }
    expect(await notifyDisputeReversalStuck(stuck)).toBe(true)
    expect(m.inserts[0]).toMatchObject({ recipient_id: 'staff-1', type: DISPUTE_NOTIFICATION_TYPE, reference_type: 'payment', reference_id: 'pi_1' })
    m.staff = []
    expect(await notifyDisputeReversalStuck(stuck)).toBe(false)
  })
})

describe('notifyChargeDisputeOpened', () => {
  it('tells staff and the Space owner about a disputed ticket', async () => {
    m.rows.event_tickets = { event_id: 'e1' }
    m.rows.events = { title: 'Hypnotic Sound', host_id: 'host', host_space_id: 's1', space_id: null }
    m.rows.spaces = { owner_profile_id: 'owner', slug: 'house-of-fates', name: 'House of Fates' }
    await notifyChargeDisputeOpened(dispute())
    expect(m.inserts).toHaveLength(2)
    expect(m.inserts[0]).toMatchObject({ recipient_id: 'staff-1', type: DISPUTE_NOTIFICATION_TYPE, reference_type: 'payment', reference_id: 'pi_1' })
    expect(m.inserts[1]).toMatchObject({ recipient_id: 'owner', reference_type: 'space', reference_id: 'house-of-fates' })
    const [mail, opts] = m.enqueueEmail.mock.calls[0]
    expect(mail.to).toBe('owner@example.com')
    expect(String(mail.text)).toContain('/spaces/house-of-fates/settings/shop?tab=orders')
    expect(opts).toEqual({ dedupeKey: 'dispute-opened-seller:dp_1' })
  })

  it('finds a donation and an order by the same payment id', async () => {
    m.rows.space_donations = { space_id: 's1' }
    m.rows.spaces = { owner_profile_id: 'owner', slug: 'house-of-fates', name: 'House of Fates' }
    await notifyChargeDisputeOpened(dispute())
    expect(String(m.inserts[1].body)).toContain('your donation')

    m.inserts.length = 0
    m.rows = { commerce_orders: { owner_profile_id: 'maker', owner_space_id: null, commerce_order_items: [{ title: 'Candle' }] } }
    await notifyChargeDisputeOpened(dispute())
    expect(m.inserts[1]).toMatchObject({ recipient_id: 'maker' })
    expect(String(m.inserts[1].body)).toContain('your order "Candle"')
  })

  it('still tells staff when the charge matches no sale, and emails nobody', async () => {
    await notifyChargeDisputeOpened(dispute())
    expect(m.inserts).toHaveLength(1)
    expect(m.inserts[0].recipient_id).toBe('staff-1')
    expect(m.enqueueEmail).not.toHaveBeenCalled()
  })

  it('gives a seller who is also staff one bell, not two', async () => {
    m.staff = [{ id: 'owner' }]
    m.rows.space_donations = { space_id: 's1' }
    m.rows.spaces = { owner_profile_id: 'owner', slug: 'house-of-fates', name: 'House of Fates' }
    await notifyChargeDisputeOpened(dispute())
    expect(m.inserts).toHaveLength(1)
    expect(m.enqueueEmail).toHaveBeenCalledTimes(1)
  })

  it('never throws', async () => {
    await expect(notifyChargeDisputeOpened(null as unknown as Stripe.Dispute)).resolves.toBeUndefined()
  })
})
