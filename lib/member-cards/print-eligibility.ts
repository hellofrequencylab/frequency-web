// PRINTED MEMBER CARDS, who gets one and what it costs (LIVE-3110, owner rulings 2026-12-03,
// /mnt/project-files/strategy/member-cards/MEMBER-CARD-STRATEGY.md "Who gets what"). Pure rules: the
// facts come from ./print-eligibility-store.ts, the order path (InstantCard, behind its own switch)
// reads the answer. Nothing here charges anyone; a price is what the order would cost, not a payment.
//
// The rulings, one line each:
//   · Free members get NO printed card (their digital card stays).
//   · Crew: the card ships once the member's Crew payments reach $15. First replacement free, then $15.
//   · Business owner: their Business card is included. Regulars cards $15 each or 10 for $120. Replacement $15.
//   · Collective owner: their card is included, plus 25 member cards a year; extras $10. Replacement free.
//   · Founder badge (foundingRecognized, any tier): the Founder card is free. First replacement free, then $15.

/** Crew payments a member must reach before their printed card ships ($15). */
export const CREW_CARD_THRESHOLD_CENTS = 1500
/** The standing price of a card past what is included: a Crew or Founder replacement, a Business replacement. */
const CARD_PRICE_CENTS = 1500
const REGULARS_EACH_CENTS = 1500
const REGULARS_TEN_PACK_CENTS = 12000
const COLLECTIVE_INCLUDED_PER_YEAR = 25
const COLLECTIVE_EXTRA_CENTS = 1000

/** The three approved designs (InstantCard templates Crew #42015, Business #42016, Founder #42017). */
type PrintDesign = 'crew' | 'business' | 'founder'

export type PrintFacts = {
  /** Crew by the real effective tier (Stripe column union grants). */
  crew: boolean
  /** Sum of the member's recorded Crew dues (financial_transactions, revenue_type 'dues'). */
  crewDuesCents: number
  /** Holds the Founder badge (foundingRecognized on any founding_members row of theirs). */
  founder: boolean
  /** The highest plan among the Spaces they own: 'business', 'collective', or null. */
  ownerPlan: 'business' | 'collective' | null
  /** Own cards already printed for them (first issues and replacements), by design. */
  printed: { design: PrintDesign; reason: 'first' | 'replacement' }[]
}

type OwnCardOffer =
  | { ok: true; design: PrintDesign; priceCents: number; reason: 'first' | 'replacement' }
  | { ok: false; why: 'free_member' | 'crew_below_threshold' }

/** Which design a member's own card carries. The Founder card wins, then the owner's Space card, then Crew. */
function ownDesign(f: PrintFacts): PrintDesign | null {
  if (f.founder) return 'founder'
  if (f.ownerPlan) return 'business'
  if (f.crew) return 'crew'
  return null
}

/** What the member's own printed card would cost now: a first card, or a replacement once one exists. */
export function ownCardOffer(f: PrintFacts): OwnCardOffer {
  const design = ownDesign(f)
  if (!design) return { ok: false, why: 'free_member' }
  const firstAlready = f.printed.some((p) => p.design === design && p.reason === 'first')
  if (!firstAlready) {
    if (design === 'crew' && f.crewDuesCents < CREW_CARD_THRESHOLD_CENTS) return { ok: false, why: 'crew_below_threshold' }
    return { ok: true, design, priceCents: 0, reason: 'first' }
  }
  return { ok: true, design, priceCents: replacementPriceCents(design, f), reason: 'replacement' }
}

/** A replacement for the member's own card: Collective free, Business $15, Crew and Founder first free then $15. */
export function replacementPriceCents(design: PrintDesign, f: PrintFacts): number {
  if (f.ownerPlan === 'collective') return 0
  if (design === 'business') return CARD_PRICE_CENTS
  const replaced = f.printed.filter((p) => p.design === design && p.reason === 'replacement').length
  return replaced === 0 ? 0 : CARD_PRICE_CENTS
}

/** A Business's co-branded regulars cards: $15 each, every full ten at $120. */
export function regularsPackPriceCents(count: number): number {
  const n = Math.max(0, Math.floor(count))
  return Math.floor(n / 10) * REGULARS_TEN_PACK_CENTS + (n % 10) * REGULARS_EACH_CENTS
}

/** A Collective's member cards: 25 a year included, then $10 each. `usedThisYear` counts cards already ordered. */
export function collectiveMemberCardsPriceCents(usedThisYear: number, count: number): number {
  const used = Math.max(0, Math.floor(usedThisYear))
  const n = Math.max(0, Math.floor(count))
  const free = Math.max(0, COLLECTIVE_INCLUDED_PER_YEAR - used)
  return Math.max(0, n - free) * COLLECTIVE_EXTRA_CENTS
}

/** The record an included own card writes to member_card_prints (LIVE-4885): its design, reason and
 *  price, so the order path reads the price from here and never names it. Null when the card costs the
 *  member money (that waits for member checkout) or the rules give no card. */
export function includedOwnCardRecord(offer: OwnCardOffer): { design: PrintDesign; reason: 'first' | 'replacement'; price_cents: 0 } | null {
  return offer.ok && offer.priceCents === 0 ? { design: offer.design, reason: offer.reason, price_cents: 0 } : null
}

/** Why the rules give a member no own card, in plain words for the staff queue. Null when it is included. */
export function noCardReason(offer: OwnCardOffer): string | null {
  if (offer.ok) return offer.priceCents === 0 ? null : 'This card costs the member money, and member checkout for cards is not built yet.'
  if (offer.why === 'free_member') return 'Free members do not get a printed card.'
  return `Their Crew payments have not reached $${CREW_CARD_THRESHOLD_CENTS / 100} yet.`
}
