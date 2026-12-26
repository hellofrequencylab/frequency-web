// THE PRICING GRID — the pure model behind the public /pricing page: every ADVERTISED offering (the two
// MEMBER tiers and the four SPACE tiers: Free, Business, Collective, Non Profit) and the detailed feature
// comparison beneath them. The five-tier ladder (ADR-1709): Members join, Crew hosts, a Space runs,
// Business sells, Collective connects.
//
// ADVERTISED, not "every tier that exists": the Space columns come from spacePlanRows, which maps
// lib/pricing/display.ts ADVERTISED_SPACE_PLANS. Independent is a real, sellable tier that is NOT on
// that list (owner ruling 2026-09-08, LIVE-227) and so appears in no column here, no comparison cell,
// and no answer-engine line. Read the constant's doc before adding a tier back.
//
// THE ONE RULE THIS MODULE EXISTS TO ENFORCE: no cell in the comparison is typed by hand. Every cell is
// DERIVED from the same code the product actually gates on, so the page cannot drift from what a plan
// really grants:
//
//   * an ENTITLEMENT row reads planEntitlementKeys(plan) — the tier depth key sets in
//     lib/pricing/plans.ts. Move a key between those sets and this grid moves with it.
//   * a GATE row reads meetsGate(FEATURE_GATES[feature]) — lib/pricing/gates.ts, the real minimum
//     entitlement each feature is gated on.
//   * a METER row reads the tier's rung on the feature's usage ladder — lib/pricing/feature-meters.ts,
//     the one map of per-tier allowances.
//   * the NETWORK FEE row reads take_rate.network_bps, the ACTUAL per-plan rate lib/billing/fees.ts
//     charges, but ONLY on a column that takes payments. Selling starts at Business (ADR-1709), so the
//     personal columns and the free Space read "tips only" instead of a rate: the free and personal
//     rungs survive in the vector as default-deny values, never as a price anyone is quoted.
//   * the SELLING row reads the `space_payments` gate through planTakesPayments
//     (lib/pricing/payments-gate.ts), the same plan check every money path asks, with the operator's
//     overrides merged in.
//   * the AI ADD-ON row reads ADDON_ENTITLEMENT_KEYS: the add-on keys are in no tier base, so the row
//     resolves to the metered price on every paid tier and to "not available" on Free. Fold those keys
//     into a tier base and the row flips to "Included" on its own.
//   * every PRICE reads the operator-editable pricing config (getPricingValues), through the shared
//     display helpers (memberTierRows / spacePlanRows / formatCents), so a price change at
//     /admin/pricing needs no deploy. Crew reads as "from $X/mo" because it is pay-what-you-want and the
//     configured amount is its floor.
//
// PURE + framework-independent (no React / Supabase / Next / Stripe), like the rest of lib/pricing/*, so
// the whole grid is unit-testable and the page is a renderer with no pricing logic of its own. The IO
// (getPricingValues) lives at the call site and is handed in.
//
// VOICE (docs/CONTENT-VOICE.md): plain sentences, no em dashes, nothing that narrates the reader's
// feelings, and no claim the config does not back. Labels come from the naming canon (docs/NAMING.md):
// Member, Crew, Space, Business, Collective, Non Profit.

import { BETA_CTA_HREF, BETA_CTA_LABEL, operatorStartHref } from '@/lib/site'
import { addOnHref } from '@/lib/pricing/addon-links'
import {
  networkTakeRateBpsForPlan,
  networkTakeRateFromStored,
  type CatalogItemKey,
  yearlyFromMonthly,
} from '@/lib/billing/pricing-keys'
import { ENTITLEMENT_LABEL, type EntitlementTier } from '@/lib/core/entitlement'
import type { ResolvedCatalogItem } from './catalog-config'
import {
  ADVERTISED_SPACE_PLANS,
  annualDiscountNote,
  formatBps,
  formatCents,
  memberTierRows,
  spacePlanRows,
  trialNote,
  type PriceRow,
} from './display'
import { allowanceAt, allowanceLabel, currentMeterStepIndex, featureMeter, siblingAllowanceText } from './feature-meters'
import { CREW_SPACE_METER_FLOORS, PLACEHOLDER_METER_LIMITS } from './meter-limits'

/** What every paid column says about Vera (owner ruling 2026-12-12, LIVE-3670). */
export const VERA_FAIR_USE = 'Included, fair use'
import { COLLECTIVE_FOUNDING_ENDS_LABEL, FOUNDING_RATE_NOTE, isBetaPricingActive, networkFoundingOpen } from './beta'
import { meetsGate, mergeGate, type FeatureGateOverrides, type GateAxis } from './gates'
import { planTakesPayments } from './payments-plan'
import { PLAN_STORY } from './plan-story'
import {
  ADDON_ENTITLEMENT_KEYS,
  CREW_SPACE_ENTITLEMENT_KEYS,
  SPACE_PLAN_LABEL,
  NETWORK_PLAN,
  networkCheckoutOpen,
  networkFoundingYearCents,
  networkPackageYearCents,
  planEntitlementKeys,
  type AddonKey,
  type SpacePlan,
} from './plans'
import type { PricingDefaults } from './settings'

// ── The inputs (all operator-editable config, resolved by the caller) ────────────────────────────────

/** Everything the grid needs, resolved by the caller from the operator-editable config. Handed in so
 *  this module stays pure: `values` is getPricingValues() (the pricing_settings layer, which carries the
 *  plan/tier prices, the trial, the annual discount, and the take-rates) and `catalog` is the resolved
 *  catalog config (which carries the metered add-on amounts). */
export interface PricingGridInput {
  values: PricingDefaults
  /** The resolved catalog items, keyed (catalogConfigByKey(loadCatalogConfig())). */
  catalog: Record<CatalogItemKey, ResolvedCatalogItem>
  /** Is the Opening Beta pricing window still open (isBetaPricingActive())? The page passes the SAME
   *  answer the checkout asks, so the table can never quote a rate the checkout has stopped charging
   *  (ADR-880). Omitted = the live clock, which is still the honest answer; it is a parameter so the
   *  grid stays pure and both sides of the cutover are testable. */
  betaActive?: boolean
  /** The operator's feature-gate overrides (loadFeatureGateOverrides()), merged over the code map the
   *  way featureAllowed does. Omitted = the code map alone. Threading them in is what keeps a gate an
   *  operator RAISED from still reading "Included" on /pricing (ADR-880); resolving them here would
   *  make this module server-only, so the page resolves and hands them down. */
  gateOverrides?: FeatureGateOverrides
}

/** The beta-window answer for an input: explicit when the caller resolved it, else the live clock (the
 *  same call the checkout makes). PURE-ish by construction: every consumer takes it from here. */
function betaActiveFor(input: PricingGridInput): boolean {
  return input.betaActive ?? isBetaPricingActive()
}

// ── Offerings: the six advertised columns, each fully priced ─────────────────────────────────────────

/** One sellable offering: a member tier or a Space tier, with everything a buyer needs to decide.
 *  `axis` + `tier` are what the comparison grid resolves its cells against, so a column and its grid
 *  cells can never describe different tiers. */
export interface Offering {
  /** Stable id (also the grid column id): 'member' | 'crew' | 'free' | 'business' | ... */
  id: string
  /** Which ladder this offering sits on: the personal membership tier, or the Space plan. */
  axis: GateAxis
  /** The tier label on that ladder ('free' | 'crew', or a SpacePlan). */
  tier: string
  /** The naming-canon label (Member, Crew, Free, Business, Collective, Non Profit). */
  label: string
  /** What this offering is, in a few words. */
  tagline: string
  /** One plain sentence on who it is for. */
  forWho: string
  /** The monthly price label ("Free", "$19/mo", or "from $4.99/mo" for pay-what-you-want Crew). */
  monthly: string
  /** The raw monthly cents behind that label (0 for a free tier), for callers that must compute: the
   *  JSON-LD Offer amount is the same number the page prints, never a second source. */
  monthlyCents: number
  /** The yearly price label ("$190/yr"), or null when there is no yearly price (free tiers). */
  yearly: string | null
  /** The crossed-out monthly LIST anchor ("$29") when this offering is sold at a lower beta rate, else
   *  null. Derived from the config (an anchor reads only when list_cents is above monthly_cents), so no
   *  tier can claim a discount the operator has not set. */
  listAnchor: string | null
  /** The honest beta line, present only where an anchor is. Null otherwise. */
  betaNote: string | null
  /** The trial line, present only where a trial applies (paid Space plans). Null otherwise. */
  trial: string | null
  /** The billing line (how it is billed, including the yearly deal). */
  billing: string
  /** The network take-rate line for this offering. */
  takeRate: string
  /** The NUMBER behind that line: the network-sourced take-rate for this offering, in basis points.
   *  Carried alongside the sentence so a caller that needs the bare rate (an answer-engine line, a
   *  comparison, a JSON-LD field) reads it instead of parsing the prose back apart. */
  networkRateBps: number
  /** The finder's fee in words, rate and cap together ("10% once, never more than $20"), or null on an
   *  offering that pays none: one that does not sell, or Non Profit (ADR-1978). Read from the vector. */
  findersFee: string | null
  /** Can this offering take payments (paid tickets, memberships, donations, shop checkout, booking
   *  deposits)? False on Member, Crew and the free Space (ADR-1709): Crew takes tips and a free Space takes
   *  donations and tips (ADR-1978). Read off the
   *  payments gate, so the page's selling line and the gate the checkout asks cannot disagree. */
  sells: boolean
  /** True for the ONE recommended card on the page: Business, where selling opens. One crown, not a
   *  pair: a pricing page that recommends two plans recommends neither (LIVE-759). The page float and
   *  the comparison emphasis both read THIS flag. */
  featured: boolean
  cta: { label: string; href: string }
}

/** The partner Spaces a Collective hub links (the 2026-10-16 split; the cap is enforced in
 *  lib/collective/partners.ts COLLECTIVE_PARTNER_CAP, which is server code this pure module does not
 *  import). A quantity, not a price, and the one place the public copy reads it. */
export const COLLECTIVE_PARTNER_CAP = 10

/** The plain who-it-is-for + tagline copy per offering. Copy only, never a number: every figure on an
 *  offering is read from the config below. */
const OFFERING_COPY: Record<string, { tagline: string; forWho: string }> = {
  member: {
    tagline: 'Join everything, free.',
    forWho:
      'Anyone who wants to find their people, go to things, and join Circles. You can host a Circle and a couple of free Events of your own.',
  },
  crew: {
    // Crew is contribute what you want (ADR-1084), and that has to be SAID, not implied by a "from" in
    // front of a number. An answer engine lifting this line otherwise reports the floor as the price.
    // Owner 2026-12-14 (LIVE-3813, "Support only, Spaces stay free"): Crew is a way to back the work at any
    // amount, never the price of a Space or a tool. It lives behind the switch on the Member card.
    tagline: 'Back the work, at any amount you like.',
    forWho:
      'Anyone who wants to back the people and the work behind Frequency. You pick the amount and how often, every amount gets the same Crew, it turns on donations and tips for your Space, and membership stays free either way.',
  },
  free: {
    // Owner ruling 2026-12-14 (LIVE-3812, "Support only, Spaces stay free"): opening a Space is free, beta or not.
    tagline: 'Open a Space, free.',
    forWho:
      'Anyone opening a Space. It is free, with limits sized for a launch. It takes donations and tips when its owner has Crew, and selling starts at Business.',
  },
  business: {
    tagline: 'Selling starts here.',
    forWho:
      'Practitioners, teachers who work across studios, studio owners, and community leaders ready to charge: paid tickets, memberships, donations, a shop and booking deposits, with the limits lifted.',
  },
  // The split (owner ruling 2026-10-15, SCAN-961): Collective is many owners working together, Network
  // is one owner running many groups. The cards say which one a reader is.
  collective: {
    tagline: 'Grow together without giving anything up.',
    // The "existing Collectives keep their member Spaces" note is a grandfathering fact, so it lives in
    // the FAQ (pricing-faq.ts), not on the card a new buyer reads.
    forWho: `Separate groups that partner: a hub that links up to ${COLLECTIVE_PARTNER_CAP} partner Spaces, cross-listed Circles and Journeys, and a shared calendar. Each partner keeps its own members and payouts.`,
  },
  network: {
    tagline: 'Run every location as one organization.',
    forWho: `One organization with locations: ${NETWORK_PLAN.includedChapters} locations to start and ${NETWORK_PLAN.centralAdmins} central admins included, one membership that works in every location, one network calendar and home, and a roll-up report. Location leaders see only their own location.`,
  },
  nonprofit: {
    tagline: 'Business tools, verified.',
    forWho:
      'Verified 501(c)(3) organizations: everything Business does, with donations built in and no finder’s fee. A Non Profit Collective is there for a network of them.',
  },
}

/** The honest beta framing shown ONLY beside a real crossed-out anchor. Only a paid Founding Year locks the rate
 *  (owner 2026-12-03); before that it read: the rate is locked for as long
 *  as the subscription is kept (lib/pricing/beta.ts grandfathering). No countdown, no urgency. */
export const BETA_RATE_NOTE = 'Beta rate. Pay for the Founding Year to lock it for as long as you keep the plan.'

/** Build the price half of an offering from a display PriceRow (the shared priceRow shaping, which is
 *  also what decides whether a crossed-out anchor reads at all). */
function pricedOffering(
  row: PriceRow,
): Pick<Offering, 'monthly' | 'monthlyCents' | 'yearly' | 'listAnchor' | 'betaNote'> {
  return {
    monthly: row.monthlyCents > 0 ? `${row.monthly}/mo` : 'Free',
    monthlyCents: row.monthlyCents,
    yearly: row.annual != null && (row.annualCents ?? 0) > 0 ? `${row.annual}/yr` : null,
    listAnchor: row.list,
    // Collective's struck anchor is its standing Founding intro (lib/pricing/beta.ts FOUNDING_OPEN_ITEMS),
    // not a beta rate, so it reads the Founding sentence; any other anchor is the beta window's.
    betaNote: row.list ? (row.key === 'collective' ? FOUNDING_RATE_NOTE : BETA_RATE_NOTE) : null,
  }
}

// ONLY A PAYING ACCOUNT TAKES MONEY (ADR-1978). Three columns do not sell, and each says its own truth:
// the free membership takes no money at all, Crew takes tips, and a free Space whose owner has Crew takes donations and tips and
// sells nothing.

/** The fee line on the free membership: it takes no money. */
const NO_MONEY_LINE = `No payments. Tips come with Crew, at 0% ${PLAN_STORY.plusProcessing}`

/** The fee line on Crew: tips, which carry no platform fee. */
const TIPS_ONLY_LINE = `Tips only, no platform fee (0%), ${PLAN_STORY.plusProcessing}`

/** The fee line on a free Space: donations and tips, and no selling. */
const DONATIONS_ONLY_LINE = `Donations and tips only, with Crew. 0% on your own people, ${PLAN_STORY.plusProcessing}`

/** The finder's fee in words (ADR-1978): the rate, its cap, and that it is charged once. Both figures
 *  are read from the operator vector, never typed. */
function findersFeePhrase(bps: number, capCents: number): string {
  return `${formatBps(bps)} once, never more than ${formatCents(capCents)}`
}

/** The fee line on a column that sells: the promise first, then the finder's fee. A plan with no
 *  finder's fee (Non Profit) says so instead of quoting a 0% introduction. */
function sellingRateLine(bps: number, capCents: number): string {
  const own = `0% on your own people ${PLAN_STORY.plusProcessing}`
  return bps > 0
    ? `${own}, ${findersFeePhrase(bps, capCents)}, on a customer the network introduces`
    : `${own}, and no finder's fee`
}

/** The two MEMBER offerings, in ladder order: Member (free) and Crew. PURE.
 *
 *  Members get no trial: the free tier IS the trial (space-plan-checkout only sets trial days on Space
 *  plans), so no member column claims one. */
export function memberOfferings(input: PricingGridInput): Offering[] {
  const { values } = input
  // THE SAME ROW /upgrade AND THE PRICE TABLES RENDER. memberTierRows is where the "from" prefix lives,
  // because Crew is pay-what-you-want and its configured amount is a floor. Building the row with a bare
  // priceRow() here is how this column came to quote "$4.99/mo" as though it were the price while the
  // tables beside it read "from $4.99" — one offer, two figures. One builder, one figure.
  const crew = memberTierRows(values)[0]!
  // NEITHER MEMBER COLUMN SELLS (ADR-1709). Personal selling is off on every personal tier. Tips come
  // with Crew (ADR-1978), at 0%. The personal rungs (`member_free_bps`, `member_bps`) stay in the vector as default-deny
  // values only, so no column quotes them: the number a reader sees is the 0% a tip carries.
  return [
    {
      id: 'member',
      axis: 'tier',
      tier: 'free',
      label: ENTITLEMENT_LABEL.free,
      ...OFFERING_COPY.member!,
      monthly: 'Free',
      monthlyCents: 0,
      yearly: null,
      listAnchor: null,
      betaNote: null,
      trial: null,
      billing: 'Free forever. No card.',
      takeRate: NO_MONEY_LINE,
      networkRateBps: 0,
      findersFee: null,
      sells: false,
      featured: false,
      // BETA_CTA_HREF is the one front door (now /join, the Funnels induction, ADR-1090).
      // History: this CTA once hardcoded '/join' when that was NOT a route and 404'd for
      // every visitor — the constant is the guard against a second drift.
      cta: { label: BETA_CTA_LABEL, href: BETA_CTA_HREF },
    },
    {
      id: 'crew',
      axis: 'tier',
      tier: 'crew',
      label: crew.label,
      ...OFFERING_COPY.crew!,
      ...pricedOffering(crew),
      trial: null,
      billing: `Monthly or yearly. ${annualDiscountNote(values)}`,
      takeRate: TIPS_ONLY_LINE,
      networkRateBps: 0,
      findersFee: null,
      sells: false,
      // One recommended card on the page, and it is Business (see the `featured` doc above).
      featured: false,
      cta: { label: 'Join Crew', href: '/upgrade' },
    },
  ]
}

/** The four ADVERTISED Space offerings, in ladder order: Free, Business, Collective, Non Profit. PURE.
 *
 *  A free Space is a real Space, available to anyone, and the whole product rather than a trial of it
 *  (docs/CORE-MODEL.md §1). The paid rungs are what a Space takes once money is moving through it. The paid
 *  rows come from spacePlanRows (the shared display shaping over the operator-set plan prices), which
 *  maps ADVERTISED_SPACE_PLANS, so the crossed-out anchor appears exactly where the config carries one
 *  and a tier the owner has taken off the public ladder cannot reappear here. */
export function spaceOfferings(input: PricingGridInput): Offering[] {
  const { values } = input
  // BETA AUTO-REVERT (ADR-880): the ladder is shaped through the beta window, so on the cutover the
  // list price becomes the price, the strike disappears, and the beta note goes with it. Before that,
  // the beta rate reads under its anchor exactly as it does today.
  const paid = spacePlanRows(values, betaActiveFor(input))
  const trial = trialNote(values)
  // The plan finds its RUNG through the one resolver (LIVE-230); nothing here indexes the vector by name.
  const ladder = networkTakeRateFromStored(values.take_rate)
  const rateBps = (plan: SpacePlan): number => networkTakeRateBpsForPlan(plan, ladder)
  const sells = (plan: SpacePlan): boolean => planTakesPayments(plan, input.gateOverrides)
  const rate = (plan: SpacePlan): string =>
    sells(plan) ? sellingRateLine(rateBps(plan), ladder.capCents) : DONATIONS_ONLY_LINE
  const fee = (plan: SpacePlan): string | null =>
    sells(plan) && rateBps(plan) > 0 ? findersFeePhrase(rateBps(plan), ladder.capCents) : null

  const free: Offering = {
    id: 'free',
    axis: 'plan',
    tier: 'free',
    label: SPACE_PLAN_LABEL.free,
    ...OFFERING_COPY.free!,
    monthly: 'Free',
    monthlyCents: 0,
    yearly: null,
    listAnchor: null,
    betaNote: null,
    trial: null,
    billing: 'Free. No card.',
    takeRate: rate('free'),
    networkRateBps: sells('free') ? rateBps('free') : 0,
    findersFee: fee('free'),
    sells: sells('free'),
    featured: false,
    cta: { label: 'Start a free Space', href: operatorStartHref('free') },
  }

  return [
    free,
    ...paid.map((row): Offering => {
      const plan = row.key as SpacePlan
      return {
        id: plan,
        axis: 'plan',
        tier: plan,
        label: row.label,
        ...(OFFERING_COPY[plan] ?? { tagline: row.label, forWho: '' }),
        ...pricedOffering(row),
        trial,
        billing: `Monthly or yearly. ${annualDiscountNote(values)}`,
        takeRate: rate(plan),
        networkRateBps: sells(plan) ? rateBps(plan) : 0,
        findersFee: fee(plan),
        sells: sells(plan),
        // The page's one recommended card (see the `featured` doc above): Business, where selling opens.
        featured: plan === 'business',
        cta: {
          label: plan === 'nonprofit' ? 'Get verified' : plan === 'collective' ? 'Start a Collective' : 'Start with Business',
          // Non Profit goes through the add-on route, so an owner lands on verification, not the builder (SCAN-1640).
          href: plan === 'nonprofit' ? (addOnHref('nonprofit') ?? operatorStartHref(plan)) : operatorStartHref(plan),
        },
      }
    }),
    networkOffering(rate('network'), sells('network') ? rateBps('network') : 0, fee('network'), trial),
  ]
}

/** The Network card (SCAN-961). Once its Stripe price exists (networkCheckoutOpen, SCAN-980) the button
 *  starts a Network; before that it opens the Networks page. The price reads "from". Every figure is NETWORK_PLAN. */
/** The Network Founding line, present only while the offer is open (owner 2026-10-20). */
function networkFoundingNote(): string | null {
  if (!networkFoundingOpen()) return null
  const first = networkFoundingYearCents(NETWORK_PLAN.includedChapters)
  return first === null ? null : `Founding offer: pay for the year and get it for nine months, ${formatCents(first)} for the first year, then ${formatCents(yearlyFromMonthly(NETWORK_PLAN.monthlyCents))}. Ends ${COLLECTIVE_FOUNDING_ENDS_LABEL}.`
}

function networkOffering(takeRate: string, networkRateBps: number, findersFee: string | null, trial: string | null): Offering {
  const from = formatCents(NETWORK_PLAN.monthlyCents)
  return {
    id: 'network',
    axis: 'plan',
    tier: 'network',
    label: SPACE_PLAN_LABEL.network,
    ...OFFERING_COPY.network!,
    monthly: `from ${from}/mo`,
    monthlyCents: NETWORK_PLAN.monthlyCents,
    yearly: `from ${formatCents(yearlyFromMonthly(NETWORK_PLAN.monthlyCents))}/yr`,
    listAnchor: null,
    betaNote: networkFoundingNote(),
    trial,
    billing: `${formatCents(NETWORK_PLAN.baseCents)} a month plus ${formatCents(NETWORK_PLAN.chapterCents)} for each location, ${NETWORK_PLAN.includedChapters} locations at the least and up to ${NETWORK_PLAN.maxChapters}, so a Network starts at ${formatCents(NETWORK_PLAN.monthlyCents)}. Verified non profits pay ${formatCents(NETWORK_PLAN.nonprofitBaseCents)} plus ${formatCents(NETWORK_PLAN.nonprofitChapterCents)} a location. The year is two months free, or take the yearly package: ${NETWORK_PLAN.packageChapters} locations for the price of ${NETWORK_PLAN.packagePaidChapters}, ${formatCents(networkPackageYearCents())} a year, with an onboarding session and priority support.`,
    takeRate,
    networkRateBps,
    findersFee,
    sells: true,
    featured: false,
    cta: networkCheckoutOpen()
      ? // Through the add-on route, so an owner reaches the Network checkout and a visitor the setup call (SCAN-1641).
        { label: 'Start a Network', href: addOnHref('network') ?? operatorStartHref('network') }
      : { label: NETWORK_PLAN.quoteLabel, href: '/for/networks' },
  }
}

/** Every sellable offering, member ladder then Space ladder. PURE. */
export function allOfferings(input: PricingGridInput): Offering[] {
  return [...memberOfferings(input), ...spaceOfferings(input)]
}

// ── The comparison grid: rows DERIVED from the key sets, gates, meters, and config ───────────────────

/** How a cell reads: a plain yes, a plain no, or a value (an allowance, a price, a rate). */
type GridCellKind = 'yes' | 'no' | 'value'

/** One resolved cell, aligned by index to the grid's columns. */
interface GridCell {
  kind: GridCellKind
  /** What the cell reads. Always a full phrase, so a screen reader row makes sense on its own. */
  text: string
}

/** One comparison row: what the capability is, and its cell per column. */
interface GridRow {
  key: string
  label: string
  /** One plain line on what the capability actually is. */
  detail: string
  cells: GridCell[]
}

/** A named group of rows (the section a reader scans by). */
interface GridGroup {
  key: string
  label: string
  rows: GridRow[]
}

/** One column of a comparison grid: the offering it describes, reduced to what a cell resolves against. */
interface GridColumn {
  id: string
  label: string
  axis: GateAxis
  tier: string
  /** The entitlement keys this column holds when they are NOT its plan's depth set. Only the Crew Space
   *  column carries it (CREW_SPACE_ENTITLEMENT_KEYS): plan `free` for every meter and gate, plus the
   *  leadership tools a billed Crew owner's Space gets (ADR-2006, LIVE-3601). */
  keys?: readonly string[]
}

/** A whole comparison grid: its columns and its grouped rows. */
export interface FeatureGrid {
  columns: GridColumn[]
  groups: GridGroup[]
}

/** The row SOURCES: each names the code that decides the cell, never the cell itself. */
type RowSource =
  /** Reads planEntitlementKeys(plan): is this entitlement key in the tier's depth set? */
  | { from: 'entitlement'; key: string }
  /** Reads meetsGate(FEATURE_GATES[feature]): does the tier clear the feature's real minimum? */
  | { from: 'gate'; feature: string }
  /** Reads the tier's rung on the feature's usage-meter ladder (the per-tier allowance). */
  | { from: 'meter'; feature: string }
  /** Reads take_rate.finder_bps and finder_cap_cents: the finder's fee on business the network sources. */
  | { from: 'takeRate' }
  /** Reads the payments gate: can this column take payments at all? */
  | { from: 'payments' }
  /** Tips come with Crew: off on the free membership, on everywhere else. */
  | { from: 'tips' }
  /** Reads ADDON_ENTITLEMENT_KEYS + the catalog amount: the metered add-on's availability and price. */
  | { from: 'addon'; addon: AddonKey }
  /** Reads trial.days: the free trial, on the tiers that are sold. */
  | { from: 'trial' }
  /** A capability that is on for every column on this ladder (the free core). One declaration, not a
   *  hand-typed cell per column. */
  | { from: 'always'; text?: string }
  /** Vera (LIVE-3670): included, fair use, on Crew and every paid plan; a free column reads the member's daily
   *  allowance off vera_unlimited, the one Vera count the product enforces. */
  | { from: 'vera' }

interface RowDef {
  key: string
  label: string
  detail: string
  source: RowSource
}

interface GroupDef {
  key: string
  label: string
  rows: RowDef[]
}

const YES: GridCell = { kind: 'yes', text: 'Included' }
const NO: GridCell = { kind: 'no', text: 'Not included' }

/** Resolve an ENTITLEMENT cell straight from the tier depth key sets (lib/pricing/plans.ts). PURE. */
function entitlementCell(key: string, column: GridColumn): GridCell {
  if (column.axis !== 'plan') return NO
  return (column.keys ?? planEntitlementKeys(column.tier as SpacePlan)).includes(key) ? YES : NO
}

/** Resolve a GATE cell from the real feature gate (lib/pricing/gates.ts), the CODE map with the
 *  operator's overrides merged over it: exactly what featureAllowed resolves at enforcement time, and
 *  what ADR-875's beta-notice targetForGate already reads. Reading FEATURE_GATES alone (the bug ADR-880
 *  fixes) meant an operator who raised `space_crm` to Collective left /pricing still promising
 *  "Included" on Business. A feature with no gate entry and no override is ungated, which reads as
 *  included (matching featureAllowed's default-allow for an undeclared key). */
function gateCell(feature: string, column: GridColumn, overrides: FeatureGateOverrides): GridCell {
  const gate = mergeGate(feature, overrides)
  if (!gate) return YES
  const account = column.axis === 'plan' ? { plan: column.tier as SpacePlan } : { tier: column.tier as EntitlementTier }
  return meetsGate(gate, account) ? YES : NO
}

/** Resolve a METER cell: the tier's rung on the feature's usage ladder, as its plain allowance line
 *  (lib/pricing/feature-meters.ts, the one map of quantities). A tier above the top rung reads the top
 *  rung, which is exactly how the enforcement seam resolves it. */
function meterCell(feature: string, column: GridColumn): GridCell {
  const ladder = featureMeter(feature)
  if (!ladder) return NO
  // The Crew Space column (plan free, Crew's keys) shows Crew's own floor where the owner set one (LIVE-3683).
  const crewFloor = column.id === 'crew' ? CREW_SPACE_METER_FLOORS[feature] : undefined
  if (crewFloor != null) return { kind: 'value', text: allowanceLabel(crewFloor, ladder.unit, ladder.period) }
  // A sibling plan the row names (Non Profit's 5 QR codes, Network's 10 seats) shows ITS number, the
  // one allowanceAt and the gate use, never the rung it ranks with (LIVE-992).
  const own = siblingAllowanceText(feature, column.tier)
  if (own != null) {
    return allowanceAt(feature, column.tier) === 0 ? { kind: 'no', text: own } : { kind: 'value', text: own }
  }
  const step = ladder.steps[currentMeterStepIndex(ladder, column.tier)]
  if (!step) return NO
  if (step.allowance === 0) return { kind: 'no', text: allowanceLabel(0, ladder.unit, ladder.period) }
  return { kind: 'value', text: step.allowanceText }
}

/** Is this column a PAID tier? Derived, never listed: a paid Space tier is one whose depth set grants
 *  something, and a paid member tier is anything above the free floor. */
function isPaidColumn(column: GridColumn): boolean {
  if (column.axis === 'plan') return planEntitlementKeys(column.tier as SpacePlan).length > 0
  return column.tier !== 'free'
}

/** Resolve an ADD-ON cell from ADDON_ENTITLEMENT_KEYS. A tier whose depth set carries the add-on's keys
 *  reads Included (Collective for Vera AI and the custom domain); every other paid tier reads the
 *  catalog price, and Free reads "not available". */
function addonCell(addon: AddonKey, column: GridColumn, input: PricingGridInput): GridCell {
  const keys = ADDON_ENTITLEMENT_KEYS[addon]
  // A Crew Space keeps plan `free`, so no add-on is sold on it (LIVE-3601).
  if (column.keys) return { kind: 'no', text: 'Not sold with Crew' }
  if (column.axis === 'plan') {
    const held = planEntitlementKeys(column.tier as SpacePlan)
    if (keys.every((k) => held.includes(k))) return YES
  }
  if (!isPaidColumn(column)) return { kind: 'no', text: 'Not sold on the free plan' }
  const item = input.catalog[`addon_${addon}` as CatalogItemKey]
  if (!item) return { kind: 'no', text: 'Not sold yet' }
  return { kind: 'value', text: `Add-on, ${formatCents(item.month.foundingCents)}/mo` }
}

/** Resolve one cell for one row + column. THE single place a cell is decided. PURE. */
function resolveCell(source: RowSource, column: GridColumn, input: PricingGridInput): GridCell {
  switch (source.from) {
    case 'entitlement':
      return entitlementCell(source.key, column)
    case 'gate':
      return gateCell(source.feature, column, input.gateOverrides ?? {})
    case 'meter':
      return meterCell(source.feature, column)
    case 'takeRate': {
      // Only a column that sells has a finder's fee (ADR-1709, ADR-1978). The free membership takes
      // no money, Crew takes tips, and a free Space whose owner has Crew takes donations and tips.
      if (column.axis !== 'plan') {
        return column.tier === 'free' ? { kind: 'no', text: NO_MONEY_LINE } : { kind: 'value', text: TIPS_ONLY_LINE }
      }
      if (!planTakesPayments(column.tier as SpacePlan, input.gateOverrides)) {
        return { kind: 'value', text: DONATIONS_ONLY_LINE }
      }
      const vector = networkTakeRateFromStored(input.values.take_rate)
      const bps = networkTakeRateBpsForPlan(column.tier, vector)
      return { kind: 'value', text: bps > 0 ? findersFeePhrase(bps, vector.capCents) : 'No finder’s fee' }
    }
    case 'payments': {
      if (column.axis !== 'plan') {
        return column.tier === 'free' ? { kind: 'no', text: 'No payments' } : { kind: 'no', text: 'Tips only' }
      }
      return planTakesPayments(column.tier as SpacePlan, input.gateOverrides)
        ? YES
        : { kind: 'no', text: 'Donations and tips only' }
    }
    case 'tips':
      // Personal tips come with Crew (ADR-1978). A free Space takes them when its owner has Crew (lib/pricing/paying-accounts.ts).
      return column.axis === 'tier' && column.tier === 'free'
        ? { kind: 'no', text: 'Comes with Crew' }
        : { kind: 'yes', text: `Included, no platform fee, ${PLAN_STORY.plusProcessing}` }
    case 'addon':
      return addonCell(source.addon, column, input)
    case 'trial': {
      const note = trialNote(input.values)
      // Crew is pay what you want, so there is nothing to trial (LIVE-3601).
      if (column.keys) return { kind: 'no', text: 'No trial, pay what you want' }
      if (!isPaidColumn(column) || column.axis !== 'plan') return { kind: 'value', text: 'Free, nothing to trial' }
      return note ? { kind: 'value', text: note.replace(/\.$/, '') } : NO
    }
    case 'always':
      return { kind: 'yes', text: source.text ?? YES.text }
    case 'vera': {
      if (column.keys || (column.axis === 'tier' ? column.tier !== 'free' : isPaidColumn(column))) {
        return { kind: 'yes', text: VERA_FAIR_USE }
      }
      const daily = PLACEHOLDER_METER_LIMITS.vera_unlimited?.free
      return daily == null ? { kind: 'yes', text: VERA_FAIR_USE } : { kind: 'value', text: `${daily} messages a day` }
    }
  }
}

// ── The SPACE comparison: the row groups, each row naming the code that decides it ───────────────────

const SPACE_GROUPS: GroupDef[] = [
  {
    key: 'community',
    label: 'Community and profile',
    rows: [
      {
        key: 'profile',
        label: 'Your Space, page, and members',
        detail: 'Your public page, your posts, your calendar, and a place for your people to gather.',
        source: { from: 'always' },
      },
      {
        key: 'events',
        label: 'Events and calendar',
        detail: 'Create events, publish your calendar, and share a subscribe link.',
        source: { from: 'always' },
      },
      {
        key: 'space_circles',
        label: 'Circles',
        detail: 'Circles your Space runs, the Space Circle included.',
        source: { from: 'meter', feature: 'space_circles' },
      },
      {
        key: 'space_events',
        label: 'Upcoming Events',
        detail: 'Events on your calendar that have not happened yet.',
        source: { from: 'meter', feature: 'space_events' },
      },
      {
        key: 'space_qr',
        label: 'Editable QR codes',
        // Owner ruling 2026-10-06: every Space gets its stock QR code to download; editable codes
        // (change where they point after printing) are the metered part.
        detail: 'Every Space gets its own QR code to download. Editable codes can change where they point after you print them.',
        source: { from: 'meter', feature: 'space_qr' },
      },
      {
        key: 'reviews',
        label: 'Reviews and ratings',
        detail: 'The member rating and review wall on your page.',
        source: { from: 'always' },
      },
    ],
  },
  {
    key: 'crm',
    label: 'Contacts and CRM',
    rows: [
      {
        key: 'crm',
        label: 'The full CRM',
        detail: 'The pipeline, contact records, private notes and follow-up playbooks for your Space.',
        source: { from: 'entitlement', key: 'crm' },
      },
      {
        key: 'space_crm',
        label: 'Contacts',
        detail: 'How many people you can hold in the CRM.',
        source: { from: 'meter', feature: 'space_crm' },
      },
      // The Governed playbooks row left the page (LIVE-3671): it published a monthly run count nothing enforces,
      // for a tool one Space uses. Playbooks ride the same depth as the CRM, so the CRM row shows them.
      // Multiple pipelines sat here and are off the page by owner ruling (2026-10-06): they come back
      // when the feature is built. The meter stays in feature-meters for the product itself.
      {
        key: 'reporting',
        label: 'Reporting and exports',
        detail: 'Your numbers, and your contacts exportable any time.',
        source: { from: 'entitlement', key: 'reporting' },
      },
    ],
  },
  {
    key: 'comms',
    label: 'Comms',
    rows: [
      {
        key: 'space_campaigns_month',
        label: 'Email campaigns',
        detail: 'Write a campaign, pick who gets it, and send or schedule it. Free campaigns carry a Frequency footer.',
        source: { from: 'meter', feature: 'space_campaigns_month' },
      },
      {
        key: 'space_email_custom_identity',
        label: 'Your own email domain',
        detail: 'Send with a verified email identity for your Space. Domain setup and verification are required.',
        source: { from: 'entitlement', key: 'space_email_custom_identity' },
      },
      {
        key: 'space_email',
        label: 'Email sends',
        detail: 'How much you can send each month, up to 500 a day per Space so your mail keeps landing in inboxes.',
        source: { from: 'meter', feature: 'space_email' },
      },
      {
        key: 'space_automations_active',
        label: 'Active automations',
        detail: 'Follow-up that runs on its own once you set it.',
        source: { from: 'meter', feature: 'space_automations_active' },
      },
      {
        key: 'space_automation',
        label: 'Automation runs',
        detail: 'How many automated steps run for you each month.',
        source: { from: 'meter', feature: 'space_automation' },
      },
    ],
  },
  {
    key: 'money',
    label: 'Money and commerce',
    rows: [
      {
        key: 'payments',
        label: 'Take payments',
        // THE SELLING LINE (ADR-1709): paid tickets, paid memberships, donations, shop checkout and
        // booking deposits all ask one gate (`space_payments`, lib/pricing/payments-gate.ts). Read off
        // it, so the table and the checkout agree.
        detail: 'Paid tickets, paid memberships, shop checkout and booking deposits. A free Space takes donations and tips when its owner has Crew, and sells nothing else.',
        source: { from: 'payments' },
      },
      {
        key: 'tips',
        label: 'Tips',
        detail: 'People can tip a Crew member, and we take nothing from it.',
        source: { from: 'tips' },
      },
      {
        key: 'space_shop_listings',
        label: 'Shop listings',
        detail: 'Products on your page. On a free Space they take inquiries; checkout opens with selling.',
        source: { from: 'meter', feature: 'space_shop_listings' },
      },
      {
        key: 'space_storefront',
        // ADR-1709 (LIVE-753): the gate is shop CHECKOUT at Business, a channel floor checked beside
        // space_payments. Its own row so an operator who raises it sees the cell move. A free Space still
        // lists, inquiries only (the shop listings row above).
        label: 'Shop checkout',
        detail: 'Take orders and payment for your listings from your page.',
        source: { from: 'gate', feature: 'space_storefront' },
      },
      {
        key: 'space_services',
        label: 'Bookable services',
        detail: 'The services people can book with you.',
        source: { from: 'meter', feature: 'space_services' },
      },
      {
        key: 'space_bookings',
        label: 'Bookings',
        detail: 'Bookings people make with you each month.',
        source: { from: 'meter', feature: 'space_bookings' },
      },
      {
        key: 'space_membership_tiers',
        label: 'Membership tiers',
        // The tier COUNT. Charging for a tier is the paid memberships row below; a free Space's tier is
        // free to join.
        detail: 'Your own membership tiers. On a free Space a tier is free to join.',
        source: { from: 'meter', feature: 'space_membership_tiers' },
      },
      {
        key: 'space_memberships',
        label: 'Paid memberships',
        detail: 'Membership tiers people pay for, and the members on them.',
        // A GATE, not a meter. ADR-1709 (LIVE-753) put PAID memberships at Business, a channel floor
        // checked beside space_payments; a free Space keeps one free-to-join tier (the row above). The
        // `space_memberships` METER that used to back this row was deleted because capping active members
        // punishes a Space for growing. Checkout still refuses when Connect is not payout-ready.
        source: { from: 'gate', feature: 'space_memberships' },
      },
      {
        key: 'space_membership_tickets',
        label: 'Members-only ticket tiers',
        detail: 'Restrict a ticket tier to your own members.',
        source: { from: 'gate', feature: 'space_membership_tickets' },
      },
      {
        key: 'take_rate',
        label: 'Finder’s fee',
        detail:
          `Charged once, on a customer the network introduced, at their first purchase, and never more than the cap shown. You keep 100% of the business you bring in yourself, ${PLAN_STORY.afterProcessing}, and 0% applies for good, ${PLAN_STORY.plusProcessing}, to anyone already in your world: a follower, one of your members, a contact, or someone who bought before.`,
        source: { from: 'takeRate' },
      },
    ],
  },
  {
    key: 'site',
    label: 'Your site',
    rows: [
      {
        key: 'space_full_website',
        label: 'Multi-page website',
        detail: 'More than one page: your own site, run from your Space.',
        source: { from: 'entitlement', key: 'space_full_website' },
      },
      {
        // LIVE-821 (owner ruling 2026-10-06): a paid add-on on Business, included with Collective. The
        // cell reads the add-on keys against each tier's depth and the price off the catalog.
        key: 'custom_domain',
        label: 'Custom domain',
        detail: 'Your Space site on your own domain.',
        source: { from: 'addon', addon: 'custom_domain' },
      },
      // A `whitelabel` row sat here, and it went with the tier (owner ruling 2026-09-08, LIVE-227).
      // `whitelabel` is granted by the Independent depth set alone, so with Independent off the
      // advertised ladder the row resolved to "Not included" in every single column: not a comparison,
      // just a description of the one product this page must not be selling, since the standalone site
      // it promises still renders "Coming soon". The row comes back when the ladder does. The group
      // label lost "and branding" with it rather than heading a section that no longer covers any.
    ],
  },
  {
    key: 'team',
    label: 'Team and collaboration',
    rows: [
      {
        key: 'team',
        label: 'Team roles',
        detail: 'Bring people in as editors, moderators, and admins.',
        source: { from: 'entitlement', key: 'team' },
      },
      {
        key: 'space_team',
        label: 'Operator seats included',
        detail: 'The seats that come with the plan, at no extra charge. The owner always has one.',
        source: { from: 'meter', feature: 'space_team' },
      },
      {
        key: 'space_collaborators',
        label: 'Host Collaborator Spaces',
        detail: 'Host other businesses inside your Space and on your events. Being a Collaborator is free for any Space.',
        source: { from: 'gate', feature: 'space_collaborators' },
      },
    ],
  },
  {
    key: 'ai',
    label: 'AI',
    // ONE ROW (owner ruling 2026-12-12, LIVE-3670): Vera is included, fair use, on every paid plan, and the
    // Vera AI add-on left sale. The rows that sat here published counts nothing enforces (Vera messages per
    // Space, Resonance matches) and an add-on price; the real guard is the AI money caps (lib/ai), so the
    // page says "fair use" and never a number it cannot keep. Resonance (matches and next steps) is part of
    // Vera and rides every paid depth set, so its keys are shown by this row.
    rows: [
      {
        key: 'vera',
        label: 'Vera, in every tool',
        detail: 'The helper inside your tools: drafts, answers, matches and next steps. No AI add-on to buy.',
        source: { from: 'vera' },
      },
    ],
  },
  {
    key: 'programs',
    label: 'Programs and Journeys',
    rows: [
      {
        key: 'program',
        label: 'Run a Program',
        detail: 'Your model becomes a blueprint, and members start Chapters anywhere.',
        source: { from: 'entitlement', key: 'program' },
      },
      {
        key: 'space_journey_publish',
        label: 'Published Journeys',
        detail: 'Multi-week programs built from your practices.',
        source: { from: 'meter', feature: 'space_journey_publish' },
      },
      {
        key: 'space_journey',
        label: 'Journey enrollees',
        detail: 'How many people can be working through your Journeys at once.',
        source: { from: 'meter', feature: 'space_journey' },
      },
    ],
  },
  {
    key: 'support',
    label: 'Getting started and support',
    rows: [
      {
        key: 'trial',
        label: 'Free trial',
        detail: 'Try the plan before it bills.',
        source: { from: 'trial' },
      },
      {
        key: 'export',
        label: 'Export your data',
        detail: 'Your contacts and your data are yours, exportable any time, on every plan.',
        source: { from: 'always' },
      },
      {
        key: 'support',
        label: 'Help center and support',
        detail: 'The help center and a real person to write to, on every plan.',
        source: { from: 'always' },
      },
    ],
  },
]

// ── The MEMBER comparison ────────────────────────────────────────────────────────────────────────────

const MEMBER_GROUPS: GroupDef[] = [
  {
    key: 'community',
    label: 'Community',
    rows: [
      {
        key: 'join',
        label: 'Circles, events, and messaging',
        detail: 'Joining, belonging to Circles, going to events, following Spaces, and messaging. Always free.',
        source: { from: 'always' },
      },
      {
        key: 'space',
        label: 'A Space of your own',
        detail: 'Opening a Space is free, beta or not.',
        source: { from: 'always' },
      },
    ],
  },
  {
    key: 'hosting',
    label: 'Hosting on your own',
    rows: [
      {
        key: 'circle_host',
        label: 'Circles you host',
        detail: 'Circles you start and look after as a person, without a Space.',
        source: { from: 'meter', feature: 'circle_host' },
      },
      {
        key: 'event_create',
        label: 'Upcoming Events',
        detail: 'Free Events you host on your own, while they are upcoming.',
        source: { from: 'meter', feature: 'event_create' },
      },
      {
        key: 'event_guests',
        label: 'Guests per Event',
        detail: 'How many people can RSVP to one of your Events.',
        source: { from: 'meter', feature: 'event_guests' },
      },
    ],
  },
  {
    key: 'programs',
    label: 'Practices and Journeys',
    rows: [
      {
        key: 'practice_publish',
        label: 'Published Practices',
        detail: 'Practices you write and share with the community.',
        source: { from: 'meter', feature: 'practice_publish' },
      },
      {
        key: 'journey_publish',
        label: 'Published Journeys',
        detail: 'Multi-week programs you build and publish yourself.',
        source: { from: 'meter', feature: 'journey_publish' },
      },
      {
        key: 'journey_enrollees',
        label: 'Journey enrollees',
        detail: 'How many people can be working through your Journeys at once.',
        source: { from: 'meter', feature: 'journey_enrollees' },
      },
    ],
  },
  // 🔴 THE 'rewards' GROUP USED TO SIT HERE and is deliberately gone (ADR-1295, owner ruling
  // 2026-09-09, OWN-071). Its two rows were sourced `{ from: 'gate' }` on `gamification_full` and
  // `vault_cash_in`, and both gates were deleted: the Quest is a side thing we all do together, so
  // earning, spending and competing are open to every signed-in member. With the gates gone the
  // rows would have read "Included" in every column, which is a comparison table describing a
  // distinction that no longer exists. Removed rather than left true-but-empty.
  {
    key: 'ai',
    label: 'AI',
    rows: [
      {
        key: 'vera_unlimited',
        label: 'Vera messages',
        detail: 'The assistant that helps you find people, places, and things to do.',
        // Crew reads "Included, fair use" (LIVE-3671), the same words as every paid Space plan: Crew members
        // share one daily Vera budget, so "Unlimited" promised more than the product keeps.
        source: { from: 'vera' },
      },
    ],
  },
  {
    key: 'money',
    label: 'Money',
    rows: [
      {
        key: 'tips',
        label: 'Tips',
        detail: 'People can tip you for what you host, and we take nothing from it. Tips come with Crew. Add a payout account once.',
        source: { from: 'tips' },
      },
      {
        key: 'payments',
        label: 'Take payments',
        // Personal selling is off on every personal tier (ADR-1709). Selling runs through a Space on
        // Business, which any member can open.
        detail: 'Paid tickets and sales run through a Space on Business. Any member can open a Space.',
        source: { from: 'payments' },
      },
    ],
  },
]

// ── Building the grids ───────────────────────────────────────────────────────────────────────────────

/** Turn an offering into the column a cell resolves against. PURE. */
function offeringColumn(offering: Offering): GridColumn {
  return { id: offering.id, label: offering.label, axis: offering.axis, tier: offering.tier }
}

/** Build a grid: resolve every group's rows against every column. PURE. */
function buildGrid(groups: GroupDef[], columns: GridColumn[], input: PricingGridInput): FeatureGrid {
  return {
    columns,
    groups: groups.map((group) => ({
      key: group.key,
      label: group.label,
      rows: group.rows.map((row) => ({
        key: row.key,
        label: row.label,
        detail: row.detail,
        cells: columns.map((column) => resolveCell(row.source, column, input)),
      })),
    })),
  }
}

/** The SPACE comparison grid: four columns (Free, Business, Collective, Non Profit) and every row
 *  derived from the tier depth key sets, the gates, the meters, and the pricing config. PURE. The
 *  columns ARE the offerings, so the grid gains and loses a column with the advertised ladder. */
export function spaceFeatureGrid(input: PricingGridInput): FeatureGrid {
  return buildGrid(SPACE_GROUPS, spaceOfferings(input).map(offeringColumn), input)
}

/** The Crew column of the /pricing comparison table (LIVE-3601, owner card 2026-12-11 "Real Crew
 *  column, switch on"). A Space owned by a member who pays for Crew keeps plan `free`, so every meter,
 *  gate and the payments line read the free Space, and its tools read CREW_SPACE_ENTITLEMENT_KEYS, the
 *  Business depth minus selling and branding (ADR-2006). Before this the table relabelled the free
 *  Space column "Crew", which said Crew had no CRM, email or Programs while the Crew card said it did. */
function crewSpaceColumn(): GridColumn {
  return { id: 'crew', label: ENTITLEMENT_LABEL.crew, axis: 'plan', tier: 'free', keys: CREW_SPACE_ENTITLEMENT_KEYS }
}

/** The /pricing comparison grid: the Space grid with the Crew Space column after Free. PURE. */
export function pricingCompareGrid(input: PricingGridInput): FeatureGrid {
  const columns = spaceOfferings(input).map(offeringColumn)
  const at = columns.findIndex((c) => c.id === 'free') + 1
  return buildGrid(SPACE_GROUPS, [...columns.slice(0, at), crewSpaceColumn(), ...columns.slice(at)], input)
}

/** The MEMBER comparison grid: two columns (Member, Crew), derived the same way on the personal
 *  entitlement ladder. PURE. */
export function memberFeatureGrid(input: PricingGridInput): FeatureGrid {
  return buildGrid(MEMBER_GROUPS, memberOfferings(input).map(offeringColumn), input)
}

// ── The add-ons, stated once, priced from config ─────────────────────────────────────────────────────

/** One purchasable extra that rides a plan rather than being one: Vera AI and the custom domain. Both
 *  are also rows in the grid, so the difference between tiers stays visible in the comparison. Seats are
 *  not an extra: every tier includes its seats (ADR-1810). */
export interface PlanExtra {
  key: string
  label: string
  /** The price line, read from the catalog config. */
  price: string
  /** Who can buy it, derived from the tier depth key sets. */
  availability: string
  /** One plain line on what it is. */
  detail: string
}

/** The purchasable extras, priced from the operator-editable catalog. PURE.
 *
 *  The AI add-on's availability is derived: its entitlement keys are in no tier base, so it reads as an
 *  add-on on every paid tier. */
export function planExtras(input: PricingGridInput): PlanExtra[] {
  const domain = input.catalog.addon_custom_domain
  // 🔴 NAMED OVER THE ADVERTISED LADDER, NOT SPACE_PLANS. These sentences print plan names to a
  // visitor, so they are a public mention of every tier they list. Reading SPACE_PLANS here is how the
  // add-on card went on saying "Optional on every paid Space plan: Business, Collective, Non Profit,
  // and Independent" while the ladder above it had stopped showing Independent at all.
  const paidTiers = ADVERTISED_SPACE_PLANS.filter((p) => planEntitlementKeys(p).length > 0)

  // Vera AI is not an extra any more (owner ruling 2026-12-12, LIVE-3670): it is included, fair use, on every
  // paid plan. The custom domain is the one extra a Business plan can add.
  return [
    {
      key: 'custom_domain',
      label: 'Custom domain',
      price: domain
        ? `${formatCents(domain.month.foundingCents)}/mo, or ${formatCents(domain.year.foundingCents)}/yr`
        : 'Not sold yet',
      availability: addonAvailability('custom_domain', paidTiers),
      detail: 'Your Space site on your own domain. We show you the records to set, and it connects from your Space.',
    },
  ]
}

/** Who can buy an add-on, derived from the tier depth key sets over the ADVERTISED paid plans: a plan
 *  whose depth already carries the add-on's keys includes it, every other paid plan can add it.
 *  PURE. "Optional on Business and Non Profit. Included with Collective." */
export function addonAvailability(addon: AddonKey, paidPlans: readonly SpacePlan[] = ADVERTISED_SPACE_PLANS): string {
  const keys = ADDON_ENTITLEMENT_KEYS[addon]
  const includes = (p: SpacePlan) => keys.every((k) => planEntitlementKeys(p).includes(k))
  const optional = paidPlans.filter((p) => !includes(p)).map((p) => SPACE_PLAN_LABEL[p])
  const included = paidPlans.filter(includes).map((p) => SPACE_PLAN_LABEL[p])
  const parts: string[] = []
  if (optional.length > 0) parts.push(`Optional on ${listPhrase(optional)}.`)
  if (included.length > 0) parts.push(`Included with ${listPhrase(included)}.`)
  return parts.join(' ') || 'Not sold yet.'
}

/** Join labels into a plain English list ("Business, Collective, and Non Profit"). PURE. */
function listPhrase(items: readonly string[]): string {
  if (items.length === 0) return 'none yet'
  if (items.length === 1) return items[0]!
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}
