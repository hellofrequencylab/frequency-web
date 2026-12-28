import { describe, expect, it } from 'vitest'
import { KIT_GIFT_RECEIPTS, hasKitGiftReceipt, kitGiftReceipt } from './kit-gift-receipt'
import { PRIVATE_THEME_SITES } from '@/lib/theme/site-style'

// THE GIFT RECEIPT IN THE WEBSITE THEME'S LETTER (LIVE-4898). Every mapped theme returns a receipt with html, text, the
// amount and the fund; an unmapped theme (or a private kit on another Space) returns null, so the platform receipt sends.

const UNSUB = 'https://frequencylocal.com/unsubscribe?s=space-1&e=a%40example.com&t=tok'
const facts = {
  spaceName: 'Blue Door', fund: 'the roof fund', amount: '$20', date: 'December 27, 2026', note: 'For the roof',
  greetingName: 'Ada Lovelace', siteUrl: 'https://blue-door.frequencylocal.com', unsubscribeUrl: UNSUB,
}
const slugFor = (theme: string) => (PRIVATE_THEME_SITES as Record<string, readonly string[] | undefined>)[theme]?.[0] ?? 'blue-door'
const prefs = (theme: string, dials: Record<string, string> = {}) => ({ siteStyle: { theme, ...dials } })

describe('gift receipts in the website theme letter (LIVE-4898)', () => {
  it('maps the eleven-letter kits, the four-letter kits and the private kits with a receipt', () => {
    for (const t of [
      'services', 'cyberwitch', 'mindless', 'travel', 'celestial', 'alloy', 'designer', 'network-kit', 'temple-kit', 'midnight',
      'free-human', 'bold', 'wildheart', 'craftsman', 'aiden-tyack', 'copper-armory', 'meld', 'cowork', 'hearts-on-fire',
      'celestial-table', 'shear', 'boutique', 'jack-up-the-vibe',
    ]) expect(Object.keys(KIT_GIFT_RECEIPTS)).toContain(t)
  })

  for (const theme of Object.keys(KIT_GIFT_RECEIPTS)) {
    it(`${theme}: html, text, the amount, the fund and the date, with no em dash`, () => {
      const slug = slugFor(theme)
      expect(hasKitGiftReceipt(prefs(theme), slug)).toBe(true)
      const mail = kitGiftReceipt({ ...facts, slug, preferences: prefs(theme) })
      expect(mail).not.toBeNull()
      expect(mail!.html).toContain('<html')
      expect(mail!.html).toContain('$20')
      expect(mail!.text).toContain('$20')
      expect(mail!.text).toContain('the roof fund')
      expect(mail!.text).toContain('December 27, 2026')
      expect(`${mail!.html}${mail!.text}`).not.toContain('\u2014')
      expect(mail!.text).not.toMatch(/You are booked|Add to calendar|Book again|booking online|\(\)/)
    })
  }

  it('reads the dials stored on the site style', () => {
    const day = kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('services', { register: 'day', accent: 'ember' }) })!
    const night = kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('services') })!
    expect(day.html).not.toBe(night.html)
    expect(day.html).toContain('#F2643A')
  })

  it('returns null for no theme, an unknown theme, a theme with no letter, and a private kit on another Space', () => {
    for (const p of [undefined, null, {}, prefs('no-such-theme'), prefs('frequency'), prefs('daniel-tyack')]) {
      expect(kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: p })).toBeNull()
      expect(hasKitGiftReceipt(p, 'blue-door')).toBe(false)
    }
    expect(kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('aiden-tyack') })).toBeNull()
    expect(kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('copper-armory') })).toBeNull()
  })

  it('a gift with no amount still receipts the fund', () => {
    const mail = kitGiftReceipt({ ...facts, amount: null, slug: 'blue-door', preferences: prefs('designer') })!
    expect(mail.text).toContain('Your gift to the roof fund at Blue Door went through.')
  })
})
import { describe, expect, it } from 'vitest'
import { KIT_GIFT_RECEIPTS, hasKitGiftReceipt, kitGiftReceipt } from './kit-gift-receipt'
import { PRIVATE_THEME_SITES } from '@/lib/theme/site-style'

// THE GIFT RECEIPT IN THE WEBSITE THEME'S LETTER (LIVE-4898). Every mapped theme returns a receipt with html, text, the
// amount and the fund; an unmapped theme (or a private kit on another Space) returns null, so the platform receipt sends.

const UNSUB = 'https://frequencylocal.com/unsubscribe?s=space-1&e=a%40example.com&t=tok'
const facts = {
  spaceName: 'Blue Door', fund: 'the roof fund', amount: '$20', date: 'December 27, 2026', note: 'For the roof',
  greetingName: 'Ada Lovelace', siteUrl: 'https://blue-door.frequencylocal.com', unsubscribeUrl: UNSUB,
}
const slugFor = (theme: string) => (PRIVATE_THEME_SITES as Record<string, readonly string[] | undefined>)[theme]?.[0] ?? 'blue-door'
const prefs = (theme: string, dials: Record<string, string> = {}) => ({ siteStyle: { theme, ...dials } })

describe('gift receipts in the website theme letter (LIVE-4898)', () => {
  it('maps the eleven-letter kits, the four-letter kits and the private kits with a receipt', () => {
    for (const t of [
      'services', 'cyberwitch', 'mindless', 'travel', 'celestial', 'alloy', 'designer', 'network-kit', 'temple-kit', 'midnight',
      'free-human', 'bold', 'wildheart', 'craftsman', 'aiden-tyack', 'copper-armory', 'meld', 'cowork', 'hearts-on-fire',
      'celestial-table', 'shear', 'boutique', 'jack-up-the-vibe',
    ]) expect(Object.keys(KIT_GIFT_RECEIPTS)).toContain(t)
  })

  for (const theme of Object.keys(KIT_GIFT_RECEIPTS)) {
    it(`${theme}: html, text, the amount, the fund and the date, with no em dash`, () => {
      const slug = slugFor(theme)
      expect(hasKitGiftReceipt(prefs(theme), slug)).toBe(true)
      const mail = kitGiftReceipt({ ...facts, slug, preferences: prefs(theme) })
      expect(mail).not.toBeNull()
      expect(mail!.html).toContain('<html')
      expect(mail!.html).toContain('$20')
      expect(mail!.text).toContain('$20')
      expect(mail!.text).toContain('the roof fund')
      expect(mail!.text).toContain('December 27, 2026')
      expect(`${mail!.html}${mail!.text}`).not.toContain('\u2014')
      expect(mail!.text).not.toMatch(/You are booked|Add to calendar|Book again|booking online|\(\)/)
    })
  }

  it('reads the dials stored on the site style', () => {
    const day = kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('services', { register: 'day', accent: 'ember' }) })!
    const night = kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('services') })!
    expect(day.html).not.toBe(night.html)
    expect(day.html).toContain('#F2643A')
  })

  it('returns null for no theme, an unknown theme, a theme with no letter, new-world, and a private kit on another Space', () => {
    for (const p of [undefined, null, {}, prefs('no-such-theme'), prefs('frequency'), prefs('new-world'), prefs('daniel-tyack')]) {
      expect(kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: p })).toBeNull()
      expect(hasKitGiftReceipt(p, 'blue-door')).toBe(false)
    }
    expect(kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('aiden-tyack') })).toBeNull()
    expect(kitGiftReceipt({ ...facts, slug: 'blue-door', preferences: prefs('copper-armory') })).toBeNull()
  })

  it('a gift with no amount still receipts the fund', () => {
    const mail = kitGiftReceipt({ ...facts, amount: null, slug: 'blue-door', preferences: prefs('designer') })!
    expect(mail.text).toContain('Your gift to the roof fund at Blue Door went through.')
  })
})
