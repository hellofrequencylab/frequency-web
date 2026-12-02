import { describe, expect, it } from 'vitest'
import { checkDealEmail } from './first-touch-check'
import { OUTREACH_BAD, OUTREACH_GOLD } from './outreach-voice-examples'

// LIVE-2980: every gold first note passes the checks clean; every bad one is held for the reason it names.

const LEADS = ['found_event', 'come_host', 'venue', 'business_card'] as const

describe('the outreach voice example set', () => {
  it('has six gold notes per lead type and at least twelve bad ones', () => {
    for (const lead of LEADS) expect(OUTREACH_GOLD.filter((g) => g.lead === lead)).toHaveLength(6)
    expect(OUTREACH_BAD.length).toBeGreaterThanOrEqual(12)
  })

  it.each(OUTREACH_GOLD.map((g) => [g.subject, g] as const))('gold "%s" passes every check', (_s, g) => {
    const reasons = checkDealEmail(
      { subject: g.subject, body: g.body },
      { firstTouch: true, allowedLinks: g.allowedLinks, knownText: g.knownText, detailSource: g.detailSource, venue: g.lead === 'venue' },
    )
    expect(reasons).toEqual([])
  })

  it.each(OUTREACH_GOLD.map((g) => [g.subject, g] as const))('gold "%s" has a lowercase 2 to 5 word subject', (_s, g) => {
    expect(g.subject).toBe(g.subject.toLowerCase())
    const n = g.subject.trim().split(/\s+/).length
    expect(n).toBeGreaterThanOrEqual(2)
    expect(n).toBeLessThanOrEqual(5)
  })

  it.each(OUTREACH_BAD.map((b) => [b.why.slice(0, 50), b] as const))('bad "%s" is held for its reason', (_w, b) => {
    const reasons = checkDealEmail(
      { subject: b.subject, body: b.body },
      { firstTouch: true, allowedLinks: b.allowedLinks, knownText: b.knownText, detailSource: b.detailSource, venue: b.lead === 'venue' },
    )
    expect(reasons.some((r) => b.expect.test(r)), `reasons: ${reasons.join(' | ')}`).toBe(true)
  })
})

describe('the gold shape (voice spec section 3)', () => {
  it('every gold note runs 25 to 90 words before the sign-off, in three short paragraphs', () => {
    for (const g of OUTREACH_GOLD) {
      const paras = g.body.trim().split(/\n\s*\n/)
      const words = paras.slice(0, -1).join(' ').split(/\s+/).filter(Boolean).length
      expect(words, g.subject).toBeGreaterThanOrEqual(25)
      expect(words, g.subject).toBeLessThan(90)
      expect(paras.length, g.subject).toBe(4)
    }
  })
})
