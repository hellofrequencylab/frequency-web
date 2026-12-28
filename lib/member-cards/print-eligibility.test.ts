import { describe, expect, it } from 'vitest'
import {
  CREW_CARD_THRESHOLD_CENTS,
  collectiveMemberCardsPriceCents,
  includedOwnCardRecord,
  noCardReason,
  ownCardOffer,
  regularsPackPriceCents,
  replacementPriceCents,
  type PrintFacts,
} from './print-eligibility'

const base: PrintFacts = { crew: false, crewDuesCents: 0, founder: false, ownerPlan: null, printed: [] }

describe('ownCardOffer', () => {
  it('free members get no printed card', () => {
    expect(ownCardOffer(base)).toEqual({ ok: false, why: 'free_member' })
  })
  it('Crew ships once payments reach $15', () => {
    expect(ownCardOffer({ ...base, crew: true, crewDuesCents: 998 })).toEqual({ ok: false, why: 'crew_below_threshold' })
    expect(ownCardOffer({ ...base, crew: true, crewDuesCents: CREW_CARD_THRESHOLD_CENTS })).toEqual({ ok: true, design: 'crew', priceCents: 0, reason: 'first' })
  })
  it('a lapsed member with past dues but no Crew gets no new card', () => {
    expect(ownCardOffer({ ...base, crewDuesCents: 5000 })).toEqual({ ok: false, why: 'free_member' })
  })
  it('Founder card is free on any tier and wins over the others', () => {
    expect(ownCardOffer({ ...base, founder: true })).toEqual({ ok: true, design: 'founder', priceCents: 0, reason: 'first' })
    expect(ownCardOffer({ ...base, founder: true, crew: true, ownerPlan: 'business' })).toMatchObject({ design: 'founder', priceCents: 0 })
  })
  it('Business and Collective owners get their Space card included', () => {
    expect(ownCardOffer({ ...base, ownerPlan: 'business' })).toEqual({ ok: true, design: 'business', priceCents: 0, reason: 'first' })
    expect(ownCardOffer({ ...base, ownerPlan: 'collective' })).toMatchObject({ design: 'business', priceCents: 0 })
  })
  it('a second card is a replacement at the replacement price', () => {
    const crew = { ...base, crew: true, crewDuesCents: 2000, printed: [{ design: 'crew' as const, reason: 'first' as const }] }
    expect(ownCardOffer(crew)).toEqual({ ok: true, design: 'crew', priceCents: 0, reason: 'replacement' })
    expect(ownCardOffer({ ...crew, printed: [...crew.printed, { design: 'crew', reason: 'replacement' }] })).toMatchObject({ priceCents: 1500 })
  })
})

describe('replacementPriceCents', () => {
  it('Collective free, Business $15, Founder first free then $15', () => {
    expect(replacementPriceCents('business', { ...base, ownerPlan: 'collective' })).toBe(0)
    expect(replacementPriceCents('business', { ...base, ownerPlan: 'business' })).toBe(1500)
    expect(replacementPriceCents('founder', { ...base, founder: true })).toBe(0)
    expect(replacementPriceCents('founder', { ...base, founder: true, printed: [{ design: 'founder', reason: 'replacement' }] })).toBe(1500)
  })
})

describe('cards for others', () => {
  it('Business regulars: $15 each, 10 for $120', () => {
    expect(regularsPackPriceCents(1)).toBe(1500)
    expect(regularsPackPriceCents(10)).toBe(12000)
    expect(regularsPackPriceCents(13)).toBe(16500)
    expect(regularsPackPriceCents(-2)).toBe(0)
  })
  it('Collective: 25 a year included, extras $10', () => {
    expect(collectiveMemberCardsPriceCents(0, 25)).toBe(0)
    expect(collectiveMemberCardsPriceCents(20, 10)).toBe(5000)
    expect(collectiveMemberCardsPriceCents(30, 2)).toBe(2000)
  })
})

describe('the queue reads the record and the reason from the rules', () => {
  it('an included first card records at no cost', () => {
    const offer = ownCardOffer({ ...base, founder: true })
    expect(includedOwnCardRecord(offer)).toEqual({ design: 'founder', reason: 'first', price_cents: 0 })
    expect(noCardReason(offer)).toBeNull()
  })
  it('a card that costs money, or no card, records nothing and says why', () => {
    const paid = ownCardOffer({ ...base, ownerPlan: 'business', printed: [{ design: 'business', reason: 'first' }] })
    expect(includedOwnCardRecord(paid)).toBeNull()
    expect(noCardReason(paid)).toMatch(/checkout/)
    expect(includedOwnCardRecord(ownCardOffer(base))).toBeNull()
    expect(noCardReason(ownCardOffer({ ...base, crew: true }))).toBe('Their Crew payments have not reached $15 yet.')
  })
})
