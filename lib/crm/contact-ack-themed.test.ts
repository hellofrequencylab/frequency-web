import { describe, expect, it } from 'vitest'
import { themedContactAck } from './contact-ack-themed'

const base = { to: 'a@example.com', visitorName: 'Sam Lee', message: 'Size 9 please', signup: false, siteUrl: 'https://x.frequencylocal.com', unsubscribeUrl: 'https://frequencylocal.com/u/1' }

describe('themedContactAck (LIVE-3295)', () => {
  it('writes the Copper Armory receipt in its own letter and quotes the message back', () => {
    const m = themedContactAck({ ...base, slug: 'consciouscopperarmory', spaceName: 'Conscious Copper Armory', preferences: { siteStyle: { theme: 'copper-armory' } } })
    expect(m?.subject).toBe('Thanks for writing to Conscious Copper Armory')
    expect(m?.html).toContain('Size 9 please')
    expect(m?.html).toContain('Hi Sam.')
    expect(m?.html).toContain('#d08f6c')
  })
  it('writes the Jack Up the Vibe receipt and list welcome in its house letter', () => {
    const prefs = { siteStyle: { theme: 'jack-up-the-vibe' } }
    const note = themedContactAck({ ...base, slug: 'jack-up-the-vibe', spaceName: 'Jack up The Vibe', preferences: prefs })
    expect(note?.html).toContain('Young Serif')
    expect(note?.html).toContain('Size 9 please')
    const hello = themedContactAck({ ...base, message: null, signup: true, slug: 'jack-up-the-vibe', spaceName: 'Jack up The Vibe', preferences: prefs })
    expect(hello?.subject).toBe('Welcome to Jack up The Vibe')
    expect(hello?.html).toContain('We start with you')
  })
  it('leaves every other Space, and a private theme on the wrong Space, to the platform receipt', () => {
    // New World wears its own letter since the owner's card of 2026-12-28 (LIVE-4931); the platform default does not.
    expect(themedContactAck({ ...base, slug: 'someone', spaceName: 'S', preferences: { siteStyle: { theme: 'frequency' } } })).toBeNull()
    expect(themedContactAck({ ...base, slug: 'someone', spaceName: 'S', preferences: {} })).toBeNull()
    expect(themedContactAck({ ...base, slug: 'someone', spaceName: 'S', preferences: { siteStyle: { theme: 'copper-armory' } } })).toBeNull()
  })
})
