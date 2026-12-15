import { describe, it, expect, vi, beforeEach } from 'vitest'
import type Stripe from 'stripe'

// THE GUEST MEMBERSHIP WELCOME (sendGuestSpaceMembershipReceipts, LIVE-3886).
//
// A guest joined a membership on a Space website with a card and an address. This message is all
// they hold, so three properties are pinned, the same three the guest ticket email pins:
//
//   1. IT SAYS WHAT THEY BOUGHT: the Space, the plan, the price per period and what is included.
//   2. IT CARRIES EXACTLY ONE ACCOUNT OFFER, and it is the sign-in door prefilled with the address,
//      so that the TAP is what proves ownership (ADR-854). Never a token, never a one-click account.
//   3. IT NEVER THROWS. It runs from the Stripe webhook after the row is recorded. A throw there
//      turns a settled payment into a 500 and a redelivery that can only no-op.
//
// The Space is told too, the way a member join tells it: one bell, one email, and no actor, because
// a guest has no profile.

const m = vi.hoisted(() => ({
  enqueueEmail: vi.fn(async (_p: Record<string, unknown>) => {}),
  notificationsInsert: vi.fn(async (_row: Record<string, unknown>) => ({ error: null })),
  gate: vi.fn(async () => ({ allowed: true, reason: 'ok' })),
  spaces: new Map<string, Record<string, unknown>>(),
  tiers: new Map<string, Record<string, unknown>>(),
  throwOnRead: false,
}))

// Only the SEND is stubbed, so what is asserted about the text is what a mailbox receives.
vi.mock('@/lib/email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/email')>()),
  enqueueEmail: (p: Record<string, unknown>) => m.enqueueEmail(p),
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: m.gate }))
vi.mock('@/lib/profiles/account-email', () => ({
  profileAccountEmail: async (id: string) => (id === 'owner-1' ? 'owner@example.test' : null),
}))
vi.mock('./stripe', () => ({ appUrl: () => 'https://freq.test', stripe: null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (m.throwOnRead) throw new Error('postgrest unreachable')
      if (table === 'notifications') return { insert: (row: Record<string, unknown>) => m.notificationsInsert(row) }
      const store = table === 'spaces' ? m.spaces : table === 'space_membership_tiers' ? m.tiers : new Map<string, unknown>()
      return {
        select: () => ({
          eq: (_c: string, id: string) => ({
            maybeSingle: async () => ({ data: (store as Map<string, unknown>).get(id) ?? null, error: null }),
          }),
        }),
      }
    },
  }),
}))

import { guestMembershipClaimUrl, sendGuestSpaceMembershipReceipts } from './subscription-receipt'

const sub = {
  id: 'sub_guest_1',
  status: 'active',
  items: { data: [{ quantity: 1, price: { unit_amount: 9000, currency: 'usd', recurring: { interval: 'month' } } }] },
} as unknown as Stripe.Subscription

const args = { spaceId: 'space-1', guestEmail: 'jo+spa@example.com', tierId: 'tier-1', sub }
const mail = (i: number) => m.enqueueEmail.mock.calls[i]?.[0] as Record<string, string> | undefined

beforeEach(() => {
  vi.clearAllMocks()
  m.throwOnRead = false
  m.spaces.clear()
  m.spaces.set('space-1', { owner_profile_id: 'owner-1', name: 'Shear Karma LLC', brand_name: 'Shear Karma', slug: 'shear-karma' })
  m.tiers.clear()
  m.tiers.set('tier-1', { name: 'Glow', benefits: ['One facial a month', '  ', '10% off products', 7] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('what the guest is told', () => {
  it('names the Space, the plan, the price per period and what is included', async () => {
    await sendGuestSpaceMembershipReceipts(args)

    const guest = mail(0)
    expect(guest?.to).toBe('jo+spa@example.com')
    expect(guest?.subject).toBe('Your Glow membership at Shear Karma')
    expect(guest?.text).toContain('Space: Shear Karma')
    expect(guest?.text).toContain('Membership: Glow')
    expect(guest?.text).toContain('Price: $90 a month')
    expect(guest?.text).toContain('Included: One facial a month')
    expect(guest?.text).toContain('Also included: 10% off products')
    expect(guest?.html).toContain('One facial a month')
  })

  it('offers exactly one account link, and it is the sign-in door prefilled with the address', async () => {
    await sendGuestSpaceMembershipReceipts(args)

    const claimUrl = guestMembershipClaimUrl('shear-karma', 'jo+spa@example.com')
    expect(claimUrl).toBe(
      `https://freq.test/sign-in?next=${encodeURIComponent('/spaces/shear-karma')}&email=${encodeURIComponent('jo+spa@example.com')}`,
    )
    const text = mail(0)?.text ?? ''
    expect(text).toContain(`Make your account: ${claimUrl}`)
    expect(text).toContain('make an account with this same email address')
    expect(text.match(/https?:\/\//g)).toHaveLength(1)
    // Not a signup form, not a session-derived account, not a token in a URL.
    expect(text).not.toContain('/sign-up')
    expect(text).not.toContain('token')
  })

  it('goes straight to the outbox: a guest has no profile, so no preference gate is read for them', async () => {
    await sendGuestSpaceMembershipReceipts(args)
    // The one gate call is the owner's notice.
    expect(m.gate).toHaveBeenCalledTimes(1)
    expect((m.gate.mock.calls[0] as unknown[])[0]).toBe('owner-1')
  })

  it('follows the house voice: no em dashes and no exclamation marks', async () => {
    await sendGuestSpaceMembershipReceipts(args)
    for (const i of [0, 1]) {
      expect(mail(i)?.text).not.toMatch(/[—!]/)
      expect(mail(i)?.subject).not.toMatch(/[—!]/)
    }
  })

  it('still sends with a plain label when the tier cannot be read', async () => {
    m.tiers.clear()
    await sendGuestSpaceMembershipReceipts(args)
    expect(mail(0)?.subject).toBe('Your Membership membership at Shear Karma')
    expect(mail(0)?.text).not.toContain('Included')
  })
})

describe('what the Space is told', () => {
  it('one bell with no actor and one email to the owner, naming the address that joined', async () => {
    await sendGuestSpaceMembershipReceipts(args)

    expect(m.enqueueEmail).toHaveBeenCalledTimes(2)
    expect(m.notificationsInsert).toHaveBeenCalledTimes(1)
    expect(m.notificationsInsert.mock.calls[0][0]).toMatchObject({
      recipient_id: 'owner-1',
      actor_id: null,
      type: 'space_membership_paid',
      reference_type: 'space',
      reference_id: 'shear-karma',
      body: 'Someone joined Glow at Shear Karma',
    })
    const owner = mail(1)
    expect(owner?.to).toBe('owner@example.test')
    expect(owner?.subject).toBe('jo+spa@example.com joined Glow')
    expect(owner?.text).toContain('$90 a month')
    expect(owner?.text).toContain('payout account')
    // The claim link is the guest's alone.
    expect(owner?.text).not.toContain('/sign-in')
  })

  it('a Space with no owner still welcomes the guest, and logs the miss', async () => {
    m.spaces.set('space-1', { owner_profile_id: null, name: 'Shear Karma', brand_name: null, slug: 'shear-karma' })
    await sendGuestSpaceMembershipReceipts(args)
    expect(m.enqueueEmail).toHaveBeenCalledTimes(1)
    expect(mail(0)?.to).toBe('jo+spa@example.com')
    expect(m.notificationsInsert).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalled()
  })
})

describe('it never throws into the webhook', () => {
  it('logs and resolves when the Space cannot be found', async () => {
    m.spaces.clear()
    await expect(sendGuestSpaceMembershipReceipts(args)).resolves.toBeUndefined()
    expect(m.enqueueEmail).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalled()
  })

  it('logs and resolves when the read throws', async () => {
    m.throwOnRead = true
    await expect(sendGuestSpaceMembershipReceipts(args)).resolves.toBeUndefined()
    expect(m.enqueueEmail).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalled()
  })

  it('logs and resolves when the mailer itself throws, and still tells the Space', async () => {
    m.enqueueEmail.mockRejectedValueOnce(new Error('outbox down') as never)
    await expect(sendGuestSpaceMembershipReceipts(args)).resolves.toBeUndefined()
    expect(console.error).toHaveBeenCalled()
    expect(m.notificationsInsert).toHaveBeenCalledTimes(1)
    expect(mail(1)?.to).toBe('owner@example.test')
  })
})
