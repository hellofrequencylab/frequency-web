import { describe, it, expect, beforeEach, vi } from 'vitest'

// THE THEMED GIFT RECEIPT (LIVE-4898). A Space whose website wears a theme with a letter builder sends the donor's
// receipt in that theme's letter; the owner's notice and an unthemed Space's receipt stay the platform receipt.
// (Same harness as donation-receipt.test.ts. The original locks there:)
//   1. A signed-in gift enqueues TWO emails (donor + Space owner) and writes ONE bell row.
//   2. A SIGNED-OUT donor is still receipted, at the address Stripe collected, and the Space's bell
//      says "Someone" rather than naming nobody.
//   3. A donor with no address at all is logged, and the Space is still told.
//   4. An unreadable Space sends nothing and says so; nothing here throws.
//   5. The copy carries no em dash and says "payout account", never the processor's name.

const m = vi.hoisted(() => ({
  enqueueEmail: vi.fn(async (_p: Record<string, unknown>, _opts?: { dedupeKey?: string }) => {}),
  notificationsInsert: vi.fn(async (_row: Record<string, unknown>) => ({ error: null })),
  accountEmails: new Map<string, string>(),
  profiles: new Map<string, { display_name: string | null }>(),
  spaces: new Map<string, Record<string, unknown>>(),
  asks: new Map<string, { fund_label: string | null }>(),
}))

// Only the SEND is stubbed. The receipt body is wrapped by the real `emailShell` (lib/email.ts),
// so what this file asserts about the rendered message is what a mailbox actually receives.
vi.mock('@/lib/email', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/email')>()),
  enqueueEmail: m.enqueueEmail,
}))
vi.mock('@/lib/comms/send-gate', () => ({ resolveSendGate: async () => ({ allowed: true, reason: 'ok' }) }))
vi.mock('@/lib/profiles/account-email', () => ({
  profileAccountEmail: async (id: string) => m.accountEmails.get(id) ?? null,
}))
vi.mock('@/lib/unsubscribe-tokens', () => ({ buildSpaceUnsubscribeUrl: ({ email }: { email: string }) => `https://freq.test/unsubscribe?e=${email}` }))
vi.mock('./stripe', () => ({ appUrl: () => 'https://freq.test', stripe: null }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'notifications') return { insert: (row: Record<string, unknown>) => m.notificationsInsert(row) }
      const store =
        table === 'profiles' ? m.profiles : table === 'spaces' ? m.spaces : table === 'space_donation_asks' ? m.asks : null
      if (!store) throw new Error(`unexpected table ${table}`)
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

import { sendDonationReceipts } from './donation-receipt'

const gift = { id: 'gift-1', spaceId: 'space-1', askId: 'ask-1', donorProfileId: 'donor-1', amountCents: 2000, currency: 'usd', message: 'For the roof' }

beforeEach(() => {
  vi.clearAllMocks()
  m.accountEmails.clear()
  m.accountEmails.set('donor-1', 'donor@example.test')
  m.accountEmails.set('owner-1', 'owner@example.test')
  m.profiles.clear()
  m.profiles.set('donor-1', { display_name: 'Ada Lovelace' })
  m.profiles.set('owner-1', { display_name: 'Grace Hopper' })
  m.spaces.clear()
  m.asks.clear()
  m.asks.set('ask-1', { fund_label: 'the roof fund' })
})

const space = (preferences: unknown) =>
  m.spaces.set('space-1', { owner_profile_id: 'owner-1', name: 'Blue Door', brand_name: null, slug: 'blue-door', preferences })

describe('the donor receipt wears the website theme letter (LIVE-4898)', () => {
  it('a Space on Designer sends the donor the Designer letter; the owner notice is the platform receipt', async () => {
    space({ siteStyle: { theme: 'designer' } })
    await sendDonationReceipts(gift)
    expect(m.enqueueEmail).toHaveBeenCalledTimes(2)
    const donor = m.enqueueEmail.mock.calls[0][0] as Record<string, string>
    expect(donor.subject).toBe('Your gift to Blue Door')
    expect(donor.text).toContain('Thank you for your gift.')
    expect(donor.text).toContain('$20')
    expect(donor.text).toContain('the roof fund')
    expect(donor.text).toContain('https://freq.test/unsubscribe?e=donor@example.test')
    const owner = m.enqueueEmail.mock.calls[1][0] as Record<string, string>
    expect(owner.text).toContain('payout account')
    expect(owner.text).not.toContain('Thank you for your gift.')
  })

  it('an unthemed Space sends exactly the platform receipt', async () => {
    // The platform shell picks its hero picture at random (lib/theme/email-type.ts); hold it still so both sends match.
    vi.spyOn(Math, 'random').mockReturnValue(0)
    space(undefined)
    await sendDonationReceipts(gift)
    const plain = m.enqueueEmail.mock.calls[0][0] as Record<string, string>
    vi.clearAllMocks()
    space({ siteStyle: { theme: 'frequency' } })
    await sendDonationReceipts(gift)
    const freq = m.enqueueEmail.mock.calls[0][0] as Record<string, string>
    expect(freq.html).toBe(plain.html)
    expect(freq.text).toBe(plain.text)
    expect(plain.text).toContain('Keep this email as your record of it.')
    vi.restoreAllMocks()
  })
})
