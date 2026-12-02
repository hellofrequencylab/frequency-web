import { describe, expect, it } from 'vitest'
import { newGiftCode, normalizeGiftCode, planGiftCards, readGiftCards, redeemGiftCard, type GiftCardRecord } from './gift-cards'

const NOW = '2026-12-02T00:00:00.000Z'

function seq(...codes: string[]) {
  let i = 0
  return () => codes[i++]
}

describe('gift card codes (SCAN-1463)', () => {
  it('makes readable codes with no look-alike characters', () => {
    const code = newGiftCode()
    expect(code).toMatch(/^GIFT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/)
    expect(newGiftCode(() => new Uint8Array(12))).toBe('GIFT-AAAA-AAAA-AAAA')
  })

  it('normalizes what a seller types', () => {
    expect(normalizeGiftCode(' gift 7kq2 m9xa p3rt ')).toBe('GIFT-7KQ2-M9XA-P3RT')
    expect(normalizeGiftCode('7KQ2M9XAP3RT')).toBe('GIFT-7KQ2-M9XA-P3RT')
    expect(normalizeGiftCode('gift-7kq2-m9xa-p3rt')).toBe('GIFT-7KQ2-M9XA-P3RT')
  })

  it('issues one code per unit, worth the unit price', () => {
    const { cards, added } = planGiftCards(
      [{ itemId: 'i1', qty: 2, unitCents: 2500 }],
      [],
      { currency: 'usd', now: NOW, makeCode: seq('GIFT-A', 'GIFT-B') },
    )
    expect(added).toBe(2)
    expect(cards.map((c) => [c.code, c.unit, c.initialCents, c.balanceCents])).toEqual([
      ['GIFT-A', 0, 2500, 2500],
      ['GIFT-B', 1, 2500, 2500],
    ])
  })

  it('is idempotent: a retried settle adds nothing', () => {
    const first = planGiftCards([{ itemId: 'i1', qty: 1, unitCents: 2000 }], [], { currency: 'usd', now: NOW, makeCode: seq('GIFT-A') })
    const again = planGiftCards([{ itemId: 'i1', qty: 1, unitCents: 2000 }], first.cards, { currency: 'usd', now: NOW, makeCode: seq('GIFT-Z') })
    expect(again.added).toBe(0)
    expect(again.cards).toEqual(first.cards)
  })

  it('never repeats a code on one order', () => {
    const { cards } = planGiftCards([{ itemId: 'i1', qty: 2, unitCents: 100 }], [], {
      currency: 'usd',
      now: NOW,
      makeCode: seq('GIFT-A', 'GIFT-A', 'GIFT-B'),
    })
    expect(cards.map((c) => c.code)).toEqual(['GIFT-A', 'GIFT-B'])
  })

  it('skips a free line', () => {
    expect(planGiftCards([{ itemId: 'i1', qty: 1, unitCents: 0 }], [], { currency: 'usd', now: NOW }).added).toBe(0)
  })

  it('reads stored records and drops malformed ones', () => {
    const good = { code: 'GIFT-A', itemId: 'i1', unit: 0, initialCents: 100, balanceCents: 100, currency: 'usd', issuedAt: NOW }
    expect(readGiftCards({ giftCards: [good, { code: 1 }, null] })).toEqual([{ ...good, redemptions: [] }])
    expect(readGiftCards(null)).toEqual([])
    expect(readGiftCards({ giftCards: 'x' })).toEqual([])
  })

  it('redeems in part and in full, and refuses more than is left', () => {
    const card: GiftCardRecord = { code: 'GIFT-A', itemId: 'i1', unit: 0, initialCents: 2000, balanceCents: 2000, currency: 'usd', issuedAt: NOW, redemptions: [] }
    const part = redeemGiftCard(card, 500, 'p1', NOW, ' Reiki ')
    expect(part.ok && part.card.balanceCents).toBe(1500)
    expect(part.ok && part.card.redemptions).toEqual([{ cents: 500, at: NOW, by: 'p1', note: 'Reiki' }])
    if (!part.ok) throw new Error('expected ok')
    expect(redeemGiftCard(part.card, 1600, 'p1', NOW)).toEqual({ ok: false, error: 'That is more than is left on this gift card.' })
    const rest = redeemGiftCard(part.card, 1500, null, NOW)
    expect(rest.ok && rest.card.balanceCents).toBe(0)
    if (!rest.ok) throw new Error('expected ok')
    expect(redeemGiftCard(rest.card, 1, null, NOW)).toEqual({ ok: false, error: 'This gift card has been used up.' })
    expect(redeemGiftCard(card, 0, null, NOW).ok).toBe(false)
    expect(redeemGiftCard(card, 1.5, null, NOW).ok).toBe(false)
  })
})

describe('gift card code randomness (SCAN-1463)', () => {
  it('skips the bytes a modulo would bias, so every character is equally likely', () => {
    const draws = [new Uint8Array(12).fill(255), new Uint8Array(12).fill(31)]
    let i = 0
    expect(newGiftCode(() => draws[i++])).toBe('GIFT-AAAA-AAAA-AAAA')
    expect(i).toBe(2)
  })
})
