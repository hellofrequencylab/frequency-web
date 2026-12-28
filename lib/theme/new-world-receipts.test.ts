import { describe, expect, it } from 'vitest'
import { themedContactAck } from '@/lib/crm/contact-ack-themed'
import { kitGiftReceipt } from '@/lib/billing/kit-gift-receipt'

// NEW WORLD WEARS ITS OWN LETTER ON THE WEBSITE RECEIPTS (LIVE-4931, owner card 2026-12-28). A Space whose website chose
// New World sends its contact receipt, list welcome and donor gift receipt in the New World letter; a Space on the platform
// default (no saved theme, or `frequency`) still gets the platform note.

const UNSUB = 'https://frequencylocal.com/u/token-4931'
const contact = { to: 'a@example.com', visitorName: 'Sam Lee', siteUrl: 'https://north-light.frequencylocal.com', unsubscribeUrl: UNSUB, spaceName: 'North Light', slug: 'north-light' }
const gift = {
  spaceName: 'North Light', fund: 'the roof fund', amount: '$20', date: 'December 28, 2026', note: null, greetingName: 'Ada',
  siteUrl: 'https://north-light.frequencylocal.com', unsubscribeUrl: UNSUB, slug: 'north-light',
}
const nw = (dials: Record<string, string> = {}) => ({ siteStyle: { theme: 'new-world', ...dials } })
const UNBOUNDED = 'Unbounded'

describe('New World receipts (LIVE-4931)', () => {
  it('a message receipt quotes the message back in the New World letter and promises no reply', () => {
    const m = themedContactAck({ ...contact, preferences: nw(), message: 'Size 9 please', signup: false })!
    expect(m.subject).toBe('Thanks for writing to North Light')
    expect(m.html).toContain(UNBOUNDED)
    expect(m.html).toContain('#1AA7C0')
    expect(m.text).toContain('Size 9 please')
    expect(m.text).toContain(UNSUB)
    expect(m.text).not.toMatch(/reads every message|replies\.|within|a few days|\u2014/i)
  })

  it('a list welcome says what happens next in neutral words', () => {
    const m = themedContactAck({ ...contact, preferences: nw(), message: null, signup: true })!
    expect(m.subject).toBe('You are on the North Light list')
    expect(m.text).toContain('You are on the North Light list.')
    expect(m.text).not.toMatch(/reads every message|will reply/i)
  })

  it('a gift receipt states the fund, amount and date and never says booking', () => {
    const m = kitGiftReceipt({ ...gift, preferences: nw() })!
    expect(m.html).toContain(UNBOUNDED)
    expect(m.text).toContain('the roof fund')
    expect(m.text).toContain('$20')
    expect(m.text).toContain('December 28, 2026')
    expect(m.text).not.toMatch(/booking|Book again|\u2014/i)
  })

  it('follows the saved accent and register', () => {
    const day = kitGiftReceipt({ ...gift, preferences: nw({ register: 'day', accent: 'signal' }) })!
    expect(day.html).toContain('#2F7CF6')
    expect(day.html).not.toBe(kitGiftReceipt({ ...gift, preferences: nw() })!.html)
  })

  it('leaves the platform default alone', () => {
    for (const preferences of [{}, { siteStyle: { theme: 'frequency' } }]) {
      expect(themedContactAck({ ...contact, preferences, message: 'Hi', signup: false })).toBeNull()
      expect(kitGiftReceipt({ ...gift, preferences })).toBeNull()
    }
  })
})
