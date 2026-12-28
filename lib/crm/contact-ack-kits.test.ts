import { describe, expect, it } from 'vitest'
import { themedContactAck, THEMED_ACK_THEMES } from './contact-ack-themed'
import { KIT_CONTACT_ACKS } from './contact-ack-kits'
import { PRIVATE_THEME_SITES } from '@/lib/theme/site-style'

const UNSUB = 'https://frequencylocal.com/u/token-4897'
const base = { to: 'a@example.com', visitorName: 'Sam Lee', siteUrl: 'https://x.frequencylocal.com', unsubscribeUrl: UNSUB, spaceName: 'North Light' }
const slugFor = (theme: string) => (PRIVATE_THEME_SITES as Record<string, readonly string[] | undefined>)[theme]?.[0] ?? 'north-light'
const prefs = (theme: string, dials: Record<string, string> = {}) => ({ siteStyle: { theme, ...dials } })

describe('website contact receipts in every theme letter (LIVE-4897)', () => {
  it('maps the public kits and the house kits', () => {
    for (const t of ['services', 'cyberwitch', 'mindless', 'travel', 'celestial', 'alloy', 'designer', 'network-kit', 'temple-kit', 'midnight', 'free-human', 'bold', 'wildheart', 'craftsman', 'aiden-tyack']) {
      expect(Object.keys(KIT_CONTACT_ACKS)).toContain(t)
    }
  })

  for (const theme of THEMED_ACK_THEMES) {
    it(`${theme}: a message receipt and a list welcome, each with html, text, subject and the unsubscribe link`, () => {
      const slug = slugFor(theme)
      const note = themedContactAck({ ...base, slug, preferences: prefs(theme), message: 'Size 9 please', signup: false })
      expect(note).not.toBeNull()
      expect(note!.subject).toBeTruthy()
      expect(note!.html).toContain('<html')
      expect(note!.html).toContain(UNSUB)
      expect(note!.text).toContain(UNSUB)
      const hello = themedContactAck({ ...base, slug, preferences: prefs(theme), message: null, signup: true })
      expect(hello).not.toBeNull()
      expect(hello!.subject).toBeTruthy()
      expect(hello!.html).toContain(UNSUB)
      expect(hello!.text).toContain(UNSUB)
    })
  }

  it('quotes the message back and promises no reply time on the new kits', () => {
    for (const theme of Object.keys(KIT_CONTACT_ACKS)) {
      const m = themedContactAck({ ...base, slug: slugFor(theme), preferences: prefs(theme), message: 'Size 9 please', signup: false })!
      expect(m.subject).toBe('Thanks for writing to North Light')
      expect(m.text).toContain('Size 9 please')
      expect(m.text).not.toMatch(/within|a few days|a day\b|\u2014/i)
      const w = themedContactAck({ ...base, slug: slugFor(theme), preferences: prefs(theme), message: null, signup: true })!
      expect(w.subject).toBe('You are on the North Light list')
      expect(w.text).not.toMatch(/\u2014/)
    }
  })

  it('reads the dials stored on the site style', () => {
    const day = themedContactAck({ ...base, slug: 'n', preferences: prefs('services', { register: 'day', accent: 'ember' }), message: 'hi', signup: false })!
    const night = themedContactAck({ ...base, slug: 'n', preferences: prefs('services'), message: 'hi', signup: false })!
    expect(day.html).not.toBe(night.html)
    expect(day.html).toContain('#F2643A')
  })

  it('returns null for an unknown theme, a theme with no letter, and a private kit on another Space', () => {
    expect(themedContactAck({ ...base, slug: 'n', preferences: prefs('no-such-theme'), message: 'hi', signup: false })).toBeNull()
    expect(themedContactAck({ ...base, slug: 'n', preferences: prefs('frequency'), message: 'hi', signup: false })).toBeNull()
    expect(themedContactAck({ ...base, slug: 'n', preferences: prefs('aiden-tyack'), message: 'hi', signup: false })).toBeNull()
  })
})
