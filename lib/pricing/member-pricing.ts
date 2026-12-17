// THE MEMBER PRICING BOX, its data. One pure builder that turns the plan catalog into the rungs the
// member-area pricing box draws: the three plans first (Crew, Business, Collective), then Network, which the
// box keeps one click down (owner 2026-12-02, LIVE-2754). Joining free is a line, not a rung. Per rung: the
// fit line, five features, the price per interval, the Non Profit price and the comparison grid.
//
// 🔴 EVERY FIGURE IS READ, NEVER TYPED (ADR-916, lib/pricing/plan-story.ts). Prices come from the catalog the
// checkout bills from (spacePlanPriceCents, NETWORK_PLAN, the PWYW config), allowances from
// PLACEHOLDER_METER_LIMITS, fees from the resolved take-rate vector, the yearly note from ANNUAL_MONTHS_FREE. A
// price or limit change moves this box with no copy edit. Plan NAMES and verbs are the canon (docs/NAMING.md).
//
// PURE and framework-free: the server loader (member-pricing-load.ts) resolves the IO and hands the inputs in;
// the client box (components/pricing/member-pricing-box.tsx) only draws what it is given. Copy follows
// docs/CONTENT-VOICE.md: plain, no em dashes, and no "0%" or "no fee" without "plus card processing".

import { foundingMonthNote } from '@/lib/billing/founding-month'
import { foundingYearCents, foundingYearNote, foundingYearOpen } from '@/lib/billing/founding-year'
import { NETWORK_PLAN, SPACE_PLAN_LABEL } from './plans'
import { SPACE_PLAN_PRICE_CENTS, spacePlanPriceCents } from './feature-tiers'
import { PLACEHOLDER_METER_LIMITS } from './meter-limits'
import { FEATURE_METERS } from './feature-meters'
import { COLLECTIVE_FOUNDING_ENDS_LABEL, networkFoundingOpen } from './beta'
import { COLLECTIVE_PARTNER_CAP } from './pricing-grid'
import { PLAN_STORY } from './plan-story'
import { yearlyNote, yearlyTag } from './display'
import { ANNUAL_MONTHS_FREE, yearlyFromMonthly, type NetworkTakeRate } from '@/lib/billing/pricing-keys'
import { formatPriceCents } from '@/lib/commerce/types'

/** Every rung the box can show, in ladder order. Network is last and sits one click down. */
export const PRICING_TIER_KEYS = ['crew', 'business', 'collective', 'network'] as const
export type PricingTierKey = (typeof PRICING_TIER_KEYS)[number]
/** The three plans the box opens on (owner 2026-12-02): Crew, Business, Collective. */
export const PRICING_FRONT_KEYS: readonly PricingTierKey[] = ['crew', 'business', 'collective']

/** A plan name from a URL (`?plan=`) as a rung, or null. The Non Profit plans ride their rung. PURE. */
export function pricingTierFromParam(raw: string | null | undefined): PricingTierKey | null {
  if (raw === 'nonprofit') return 'business'
  if (raw === 'nonprofit_collective') return 'collective'
  return (PRICING_TIER_KEYS as readonly string[]).includes(raw ?? '') ? (raw as PricingTierKey) : null
}

/** One rung of the box, every price already resolved to cents on the server. */
export interface PricingTier {
  key: PricingTierKey
  /** The ladder group label: "You" for Crew, "Space" for the plans that sell. */
  group: 'You' | 'Space'
  name: string
  verb: string
  fit: string
  /** Exactly five lines. */
  features: string[]
  /** Pay what you want: Crew has no single price, the amounts come from `crew`. */
  pwyw: boolean
  /** The monthly price charged today, or null when the rung has none (Crew). 0 is free. */
  monthlyCents: number | null
  /** The yearly price (yearlyFromMonthly of the monthly), or null. */
  yearlyCents: number | null
  /** The verified Non Profit monthly and yearly price, or null when there is none to quote. */
  nonprofitMonthlyCents: number | null
  nonprofitYearlyCents: number | null
  /** The price reads as "From": Network starts at its first three chapters. */
  from: boolean
  /** The list anchor when the charged price is a Founding price under it. */
  listMonthlyCents: number | null
  listYearlyCents: number | null
  /** A one-sentence note under the price, per interval. */
  note: { month: string; year: string }
  /** The Founding Year (LIVE-2541): yearly is paid today for February 1, 2027 to January 31, 2028, with no
   *  trial. Set on Business and Collective while it can be bought; absent everywhere else. */
  foundingYear?: { cents: number } | null
}

interface PricingCrew {
  minCents: number
  suggestedCents: number
  maxCents: number
  presetCents: number[]
}

export interface PricingBoxData {
  tiers: PricingTier[]
  /** The comparison grid: a label and one cell per tier, in ladder order. */
  comparison: { label: string; cells: string[] }[]
  /** How many allowances the grid speaks for: every plan-axis and tier-axis meter, read from the meter map. */
  allowances: number
  crew: PricingCrew
  /** Trial days on a Space plan checkout (the operator setting, default 14). 0 means none. */
  trialDays: number
  /** "Yearly is two months free.", read from the constant the yearly charge uses. */
  yearlyNote: string
  /** The short tag beside the Yearly switch ("2 months free"), from the same constant. */
  yearlyTag: string
  /** Joining is a line under the plans, never a rung. */
  joinLine: string
}

interface PricingBoxInput {
  crew: PricingCrew
  trialDays: number
  /** The resolved operator take-rate vector (resolvedNetworkRate). */
  takeRate: NetworkTakeRate
  /** Today's date, so a Founding note closes on time. */
  now?: Date
  /** Founder seats left of the 150 (LIVE-2542); null or absent when the count is unknown. */
  founderSeatsLeft?: number | null
}

const YES = '✓'
const NONE = '–'

/** The allowance on a plan-axis meter at a rung, as a number, or null for unlimited. */
function limit(feature: string, rung: string): number | null {
  const row = PLACEHOLDER_METER_LIMITS[feature]
  const value = row?.[rung]
  return typeof value === 'number' ? value : null
}

const n = (value: number | null): string => (value === null ? 'unlimited' : value.toLocaleString('en-US'))
const dollars = (cents: number): string => formatPriceCents(cents)
const bpsLabel = (bps: number): string => `${Number((bps / 100).toFixed(2))}%`
/** The finder's fee as a cell: the rate and the most it can ever be (ADR-1978). */
const findersFee = (bps: number, capCents: number): string => `${bpsLabel(bps)}, up to ${formatPriceCents(capCents)}`

/** The copy of the rungs, with every number read. Built once per request. */
function copy(input: PricingBoxInput) {
  const crewCircles = limit('circle_host', 'crew')
  const crewEvents = limit('event_create', 'crew')
  const crewJourneys = limit('journey_publish', 'crew')
  const partnerCap = COLLECTIVE_PARTNER_CAP
  const bizSeats = limit('space_team', 'business')
  const bizQr = limit('space_qr', 'business')
  const colQr = limit('space_qr', 'collective')
  // ONE finder's fee on every selling plan (ADR-1978): the rate and its cap, read from the vector.
  const finder = findersFee(input.takeRate.paid, input.takeRate.capCents)

  return {
    crew: {
      verb: 'backs',
      // Owner 2026-12-14 (LIVE-3813, "Support only, Spaces stay free"): Crew backs the work at any amount.
      // Opening a Space is free for everyone, so no Space tool is listed here; the extras below are the
      // personal limits the crew tier already carries.
      fit: 'Back the people and the work behind Frequency, at any amount you like.',
      features: [
        'A Crew mark on your profile',
        `Donations and tips on your Space, no platform fee, ${PLAN_STORY.plusProcessing}`,
        `Room to host more: ${n(crewCircles)} Circles, ${n(crewEvents)} upcoming Events and ${n(crewJourneys)} Journeys`,
        'Vera without the daily cap',
        'Pick any amount. Change it or stop any time',
      ],
    },
    business: {
      verb: 'sells',
      fit: 'For the day people want to pay you for what you hold.',
      features: [
        'Paid tickets and paid memberships',
        'Shop checkout, booking deposits and priced Journeys',
        'Your own multi-page website',
        'Higher limits on every tool',
        `${n(bizSeats)} operator seats and ${n(bizQr)} editable QR codes`,
      ],
    },
    collective: {
      verb: 'connects',
      fit: 'For groups that grow better together. Each keeps its own people and payouts.',
      features: [
        `A hub linking up to ${partnerCap} partner Spaces`,
        'Shared calendar, cross-listed Circles and Journeys',
        'Vera AI and a custom domain included',
        `${n(colQr)} editable QR codes and higher limits`,
        `The same finder’s fee as Business, ${finder}`,
      ],
    },
    network: {
      verb: 'unites',
      fit: 'For one organization gathering in many places.',
      features: [
        `${NETWORK_PLAN.includedChapters} chapters to start, up to ${NETWORK_PLAN.maxChapters}`,
        'One membership that works in every chapter',
        'Central admins and chapter leaders',
        'One network calendar, home and roll-up report',
        `The same finder’s fee as Business, ${finder}`,
      ],
    },
  } as const
}

/** The comparison rows, one cell per rung in PRICING_TIER_KEYS order (Crew, Business, Collective, Network).
 *  A cell is a short word, a check or a dash. */
function comparison(input: PricingBoxInput): PricingBoxData['comparison'] {
  // One fee, three columns: each selling plan reads its own rung, and they agree (ADR-1978).
  const cap = input.takeRate.capCents
  const colRate = findersFee(input.takeRate.collective, cap)
  const bizRate = findersFee(input.takeRate.paid, cap)
  const netRate = findersFee(input.takeRate.network, cap)
  const rows: [string, string[]][] = [
    ['Host Circles and Events', ['More', YES, YES, YES]],
    ['Your page and website', ['Site', 'Full site', 'Full site', 'Full site']],
    ['Contacts, email, bookings', ['Launch', 'Higher', 'Higher', 'Higher']],
    ['CRM, automations, team roles, Programs', [YES, YES, YES, YES]],
    ['Tips, no platform fee, plus card processing', [YES, YES, YES, YES]],
    ['Donations', [YES, YES, YES, YES]],
    ['Tickets, memberships, shop', [NONE, YES, YES, YES]],
    // Vera is included on every paid plan (owner 2026-12-12, pricing simplification): never an add-on on Business.
    ['Vera AI', [NONE, YES, YES, YES]],
    ['Custom domain', [NONE, 'Add-on', YES, YES]],
    ['Partner Spaces', [NONE, NONE, YES, NONE]],
    ['Chapters', [NONE, NONE, NONE, `${NETWORK_PLAN.includedChapters} to ${NETWORK_PLAN.maxChapters}`]],
    ['Finder’s fee, once per customer we introduce', [NONE, bizRate, colRate, netRate]],
  ]
  return rows.map(([label, cells]) => ({ label, cells }))
}

/** The whole box's data. PURE given its input. */
export function buildPricingBox(input: PricingBoxInput): PricingBoxData {
  const c = copy(input)
  const now = input.now ?? new Date()

  const monthly = (plan: Parameters<typeof spacePlanPriceCents>[0]) => spacePlanPriceCents(plan)
  const bizNow = monthly('business')
  const bizNp = monthly('nonprofit')
  const colNow = monthly('collective')
  const colList = SPACE_PLAN_PRICE_CENTS.collective.listCents
  const colNp = monthly('nonprofit_collective')
  const netNow = NETWORK_PLAN.monthlyCents
  const netNp = NETWORK_PLAN.nonprofitMonthlyCents

  const tier = (
    key: PricingTierKey,
    group: PricingTier['group'],
    name: string,
    base: { verb: string; fit: string; features: readonly string[] },
    extra: Partial<PricingTier>,
  ): PricingTier => {
    const monthlyCents = extra.monthlyCents ?? null
    return {
      key,
      group,
      name,
      verb: base.verb,
      fit: base.fit,
      features: [...base.features],
      pwyw: false,
      monthlyCents,
      yearlyCents: monthlyCents && monthlyCents > 0 ? yearlyFromMonthly(monthlyCents) : monthlyCents === 0 ? 0 : null,
      nonprofitMonthlyCents: null,
      nonprofitYearlyCents: null,
      from: false,
      listMonthlyCents: null,
      listYearlyCents: null,
      note: { month: '', year: '' },
      ...extra,
    }
  }

  // Both notes read the constant the yearly charge uses (yearlyFromMonthly), never a typed month count.
  const annual = yearlyNote()
  const monthNote = annual
  const yearNote = `Billed once a year. ${annual}`
  const paidNote = { month: monthNote, year: yearNote }

  // "Founding" is the one name for the offer (owner 2026-12-02); "Beta pricing" is retired.
  const founding =
    colList > colNow
      ? `Founding price, ${dollars(colList)} a month at list. Offer ends ${COLLECTIVE_FOUNDING_ENDS_LABEL}. Pay for the Founding Year to lock it for as long as you keep the plan. `
      : ''

  // Open while it can be bought and a Founder seat is left (LIVE-2542). An unknown count keeps it open,
  // the same way the checkout does.
  const fyOpen = foundingYearOpen(now) && (input.founderSeatsLeft == null || input.founderSeatsLeft > 0)

  const netFounding = networkFoundingOpen(now)
    ? ` First-year Founding offer: ${NETWORK_PLAN.foundingYearMonths} months instead of ${12 - ANNUAL_MONTHS_FREE}, through ${COLLECTIVE_FOUNDING_ENDS_LABEL}.`
    : ''

  const tiers: PricingTier[] = [
    tier('crew', 'You', 'Crew', c.crew, {
      pwyw: true,
      monthlyCents: null,
      yearlyCents: null,
      note: {
        month: 'Pick what you pay. Every amount gets the same Crew.',
        // Crew is monthly only (owner 2026-12-16, LIVE-4363): Yearly prices the plans, never Crew.
        year: 'Pick what you pay, billed monthly. Every amount gets the same Crew.',
      },
    }),
    tier('business', 'Space', SPACE_PLAN_LABEL.business, c.business, {
      monthlyCents: bizNow,
      nonprofitMonthlyCents: bizNp,
      nonprofitYearlyCents: yearlyFromMonthly(bizNp),
      note: paidNote,
      // The Founding Year (LIVE-2541): nine months of the monthly price, paid today, for the year from February 1.
      ...(fyOpen
        ? {
            yearlyCents: foundingYearCents('business'),
            listYearlyCents: yearlyFromMonthly(bizNow),
            // The monthly Founding Business (LIVE-2952): free through January 31, then $49 a month (not locked: only the Founding Year locks the price, owner 2026-12-03).
            note: { month: foundingMonthNote(), year: foundingYearNote('business') },
            foundingYear: { cents: foundingYearCents('business') },
          }
        : {}),
    }),
    tier('collective', 'Space', SPACE_PLAN_LABEL.collective, c.collective, {
      monthlyCents: colNow,
      listMonthlyCents: colList > colNow ? colList : null,
      listYearlyCents: colList > colNow ? yearlyFromMonthly(colList) : null,
      nonprofitMonthlyCents: colNp,
      nonprofitYearlyCents: yearlyFromMonthly(colNp),
      note: { month: `${founding}${monthNote}`, year: fyOpen ? foundingYearNote('collective') : `${founding}${yearNote}` },
      ...(fyOpen ? { yearlyCents: foundingYearCents('collective'), foundingYear: { cents: foundingYearCents('collective') } } : {}),
    }),
    tier('network', 'Space', SPACE_PLAN_LABEL.network, c.network, {
      from: true,
      monthlyCents: netNow,
      nonprofitMonthlyCents: netNp,
      nonprofitYearlyCents: yearlyFromMonthly(netNp),
      note: {
        month: `Starts at ${NETWORK_PLAN.includedChapters} chapters: ${dollars(NETWORK_PLAN.baseCents)} plus ${dollars(NETWORK_PLAN.chapterCents)} a chapter. ${monthNote}`,
        year: `${NETWORK_PLAN.includedChapters} chapters to start, then ${dollars(NETWORK_PLAN.extraChapterCents)} a month for each more.${netFounding} ${yearNote}`,
      },
    }),
  ]

  const allowances =
    Object.values(FEATURE_METERS).filter((m) => m.axis === 'plan').length +
    Object.values(FEATURE_METERS).filter((m) => m.axis === 'tier').length
  return {
    tiers,
    comparison: comparison(input),
    allowances,
    crew: input.crew,
    trialDays: input.trialDays,
    yearlyNote: annual,
    yearlyTag: yearlyTag(),
    joinLine: 'Joining Frequency is free, always.',
  }
}

/** The Space the box buys for. Null on the box means the viewer owns no Space yet. */
export interface PricingSpaceContext {
  slug: string
  name: string
  /** The Space's own plan label (spaces.plan), narrowed. */
  plan: string
  /** The viewer owns the Space and is not a staff preview, so a buy or a change is theirs to make. */
  canBuy: boolean
  /** The Space pays through a Stripe subscription, so a change switches that subscription on the page (LIVE-3251);
   *  a second checkout would bill it twice. */
  paid: boolean
  /** The interval the Space's subscription bills on, so the box can offer monthly to yearly and back. Null when
   *  it does not pay through Stripe. */
  interval?: 'month' | 'year' | null
  /** The Space is a verified 501(c)(3), so the Non Profit prices can be bought. */
  verified: boolean
  /** Business tools arrive through the Network the Space belongs to, so it has no plan of its own to change. */
  inherited: boolean
  /** An off-Stripe agreement the crew recorded runs the plan, so there is no checkout or portal to offer. */
  managed?: boolean
  /** The plan came with a Space Frequency seeded and the owner claimed (owner 2026-12-17, Shear Karma): nothing has been
   *  paid for it, so the owner may still buy that same plan (its Founding Year) instead of seeing it as already current. */
  unpaidClaim?: boolean
  /** Which plans sell right now (billing live AND the plan's own switch). */
  sellable: { business: boolean; collective: boolean; network: boolean; nonprofit: boolean; nonprofit_collective: boolean }
}

/** The viewer's own tier on the personal axis. */
export interface PricingPersonalContext {
  tier: 'member' | 'crew'
  /** Crew checkout is open (billing live AND the tier switch). */
  crewSellable: boolean
  /** Billing is off, so the free beta toggle is the only Crew path. */
  betaOpen: boolean
}

/** Which rung a Space plan label sits on in the box. Independent rides Business, the Non Profit plans ride their
 *  rung, and a free Space (or anything unknown) sits on none of the paid rungs: null. PURE. */
export function tierForSpacePlan(plan: string | null | undefined): PricingTierKey | null {
  switch (plan) {
    case 'business':
    case 'nonprofit':
    case 'independent':
      return 'business'
    case 'collective':
    case 'nonprofit_collective':
      return 'collective'
    case 'network':
      return 'network'
    default:
      return null
  }
}
