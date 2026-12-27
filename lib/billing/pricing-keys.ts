// PRICING KEYS — the pure mapping between (tier|plan, billing period, founder?) and the
// `pricing_stripe_prices` row key, plus the catalog of which keys exist (Pricing P2, ADR-363).
// PURE + framework-independent (no Stripe/Supabase/Next), like lib/billing/fees.ts, so the
// key resolution + founder-lock selection are trivially unit-testable.
//
// A key is `<tier|plan>_<period>` with an optional `_founder` suffix for the founder-locked
// variant. The founder variant is stored archived (not offered publicly) but referenced by a
// founding member's profiles.locked_price_id at checkout.

import {
  billedTier,
  isPaid,
  type EffectiveTier,
  type EntitlementTier,
} from '@/lib/core/entitlement'
import { type SpacePlan, asSpacePlan, NETWORK_PLAN, NETWORK_SITE_PLAN } from '@/lib/pricing/plans'

/** A subscription billing period. */
export type BillingPeriod = 'monthly' | 'annual'

/** The member (personal) tiers that are SOLD (free is never a paid key). Crew alone: the member ladder
 *  is Member (free) and Crew (ADR-878). Supporter left this list when it left the sellable ladder; its
 *  legacy `supporter_*` price keys stay RESOLVABLE via RETIRED_CATALOG_KEYS so any grandfathered row or
 *  locked price id still resolves, and the sync archives rather than deletes them. */
export const MEMBER_TIER_KEYS = ['crew'] as const
export type MemberTierKey = (typeof MEMBER_TIER_KEYS)[number]

/** The space-plan price-catalog keys that are SOLD self-serve (ADR-552). Collapsed to Business +
 *  Nonprofit: the two first-class paid tiers. The retired names (practitioner/organization/whitelabel)
 *  are no longer here; their legacy price keys stay resolvable via RETIRED_CATALOG_KEYS. Partner is
 *  comped, so it is intentionally not here. */
export const SPACE_PLAN_KEYS = ['business', 'nonprofit'] as const
export type SpacePlanKey = (typeof SPACE_PLAN_KEYS)[number]

/** Which billing periods each tier/plan offers. Business + Nonprofit both offer monthly + annual. The
 *  source of truth for "is there an annual price?". */
export const PERIODS_BY_KEY: Record<MemberTierKey | SpacePlanKey, readonly BillingPeriod[]> = {
  crew: ['monthly', 'annual'],
  business: ['monthly', 'annual'],
  nonprofit: ['monthly', 'annual'],
}

/** Does this tier/plan offer the given billing period? (Business + Nonprofit offer both.)
 *  Module-internal: the only caller is `memberCheckoutPriceKey` below. `PERIODS_BY_KEY` is the
 *  exported source of truth for "is there an annual price?"; read that rather than re-exporting this. */
function offersPeriod(base: MemberTierKey | SpacePlanKey, period: BillingPeriod): boolean {
  return (PERIODS_BY_KEY[base] ?? []).includes(period)
}

/** The `pricing_stripe_prices` key for a base (tier|plan) + period, with the optional founder variant.
 *  PURE — e.g. priceKey('crew', 'monthly') = 'crew_monthly'; priceKey('crew','monthly',true) =
 *  'crew_monthly_founder'. */
export function priceKey(
  base: MemberTierKey | SpacePlanKey,
  period: BillingPeriod,
  founder = false,
): string {
  return `${base}_${period}${founder ? '_founder' : ''}`
}

/** Every PUBLIC price key (no founder variants) the catalog should hold, honoring monthly-only plans.
 *  PURE — the canonical list syncPricingProductsToStripe walks. */
export function allPublicPriceKeys(): string[] {
  const keys: string[] = []
  for (const base of [...MEMBER_TIER_KEYS, ...SPACE_PLAN_KEYS]) {
    for (const period of PERIODS_BY_KEY[base]) keys.push(priceKey(base, period))
  }
  return keys
}

/** Every FOUNDER price key (the locked-variant catalog). Founder lock applies to the personal member
 *  tiers (the founding-member program is personal, ADR-362). PURE. */
export function allFounderPriceKeys(): string[] {
  const keys: string[] = []
  for (const base of MEMBER_TIER_KEYS) {
    for (const period of PERIODS_BY_KEY[base]) keys.push(priceKey(base, period, true))
  }
  return keys
}

/** Narrow an EntitlementTier to a paid member key, or null for 'free'/unknown (default-deny). PURE. */
export function asMemberTierKey(tier: EntitlementTier | string | null | undefined): MemberTierKey | null {
  return (MEMBER_TIER_KEYS as readonly string[]).includes(tier ?? '') ? (tier as MemberTierKey) : null
}

/** Narrow a plan label to a paid Stripe price-catalog key, or null for 'free'/unknown (default-deny).
 *  PURE. Checks the catalog key list directly (the legacy key axis, see SPACE_PLAN_KEYS), so it stays
 *  correct independent of the new SPACE_PLANS collapse until Phase B rewrites the catalog. */
export function asSpacePlanKey(plan: SpacePlan | string | null | undefined): SpacePlanKey | null {
  return (SPACE_PLAN_KEYS as readonly string[]).includes(plan ?? '') ? (plan as SpacePlanKey) : null
}

// ── LEGACY flat (paying-state) take-rate helpers · ADR-552 ────────────────────────────────────────────
// Superseded by the DIFFERENTIAL network vector further down (ADR-811 §A / ADR-913). Nothing on the
// charging path calls these any more: every live fee path resolves `take_rate.network_bps` + `member_bps`
// through lib/billing/fees.ts. They stay because a stored `take_rate` blob still carries the flat fields
// and must resolve to a number rather than undefined. Do not wire a new fee path to them.

/** The take-rate basis points in pricing_settings.take_rate for a space, keyed on PAYING-STATE, not the
 *  plan label (ADR-552). In the collapsed model a free space and a paying Business can BOTH carry
 *  spaces.plan = 'business' (free-vs-paid is a usage state within Business), so the rate cannot key on
 *  the label alone: it turns on whether the space has a LIVE paid subscription (`isPaying`). PURE.
 *
 *   - Non Profit → nonprofit_bps (a verified-501c3 plan is inherently paid).
 *   - Business → business_bps when paying (a live subscription item), else the higher free_bps.
 *   - free / legacy / unknown plan → free_bps (the higher rate). Never under-collect: an un-resolved or
 *     not-paying space pays the HIGHER free rate, so a misconfiguration over-collects, never charges 0%. */
export function takeRateBpsForPlan(
  plan: SpacePlan | string | null | undefined,
  takeRate: { free_bps: number; business_bps: number; nonprofit_bps: number },
  isPaying = false,
): number {
  switch (asSpacePlanKey(plan)) {
    case 'nonprofit':
      return takeRate.nonprofit_bps
    case 'business':
      // A Business pays the lower rate only with a live paid subscription; a free Business pays free_bps.
      return isPaying ? takeRate.business_bps : takeRate.free_bps
    default:
      // free / legacy / unknown plan: no live paid subscription → the higher free rate (never
      // under-collect; the free rate is now the HIGHER of the two).
      return takeRate.free_bps
  }
}

/** The application-fee cents on a gross charge for a space's take-rate, by paying-state. PURE (no I/O).
 *  Floors fractional cents so the recipient is never short-changed (mirrors platformFeeCents). */
export function takeRateCents(
  grossCents: number,
  plan: SpacePlan | string | null | undefined,
  takeRate: { free_bps: number; business_bps: number; nonprofit_bps: number },
  isPaying = false,
): number {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0
  const bps = takeRateBpsForPlan(plan, takeRate, isPaying)
  return Math.floor((grossCents * bps) / 10000)
}

/** LEGACY (ADR-596), off the charging path. The take-rate bps for an individual seller (owner_kind=
 *  'profile') read off the FLAT `take_rate` fields. Charging now goes through the network vector below
 *  (memberNetworkTakeRateBps): the take-rate applies only to network-sourced sales, and a seller's own
 *  audience is always 0%, which a flat rate cannot express. Kept only so a stored legacy blob still
 *  resolves a number. PURE. Fails safe to the higher free_bps if a row lacks member_bps (never
 *  under-collect). */
export function memberTakeRateBps(takeRate: { member_bps?: number; free_bps: number }): number {
  return typeof takeRate.member_bps === 'number' ? takeRate.member_bps : takeRate.free_bps
}

/** The application-fee cents on a gross charge for an individual paid-member seller. PURE (no I/O).
 *  Floors fractional cents so the recipient is never short-changed (mirrors takeRateCents). */
export function memberTakeRateCents(
  grossCents: number,
  takeRate: { member_bps?: number; free_bps: number },
): number {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0
  return Math.floor((grossCents * memberTakeRateBps(takeRate)) / 10000)
}

// ── The DIFFERENTIAL (network-sourced) take-rate (Phase 2, ADR-811 §A · collapsed by LIVE-230) ──────
// The Community Collective principle: we NEVER take a cut of the business a member brings themselves
// (`self` orders = 0%, always, the hard promise), and we take a small cut ONLY of the business the
// NETWORK sourced (referral / discovery / marketplace). All PURE; the IO wrappers (lib/billing/fees.ts)
// resolve the operator-set rates and thread the classified `source`.
//
// THE LADDER IS 5%, 3%, 0% (ADR-1709, LIVE-754, superseding ADR-1335): Business and Independent pay 5% on
// a network-sourced sale, Collective 3%, Non Profit and Non Profit Collective 0%, and every Space pays 0%
// on its own audience. The free rung (10%) is a default-deny value only, because a free Space no longer
// sells (LIVE-753). It is keyed by RUNG, not by plan name.
// A plan resolves to its rung through `takeRateRungForPlan` below, which is the ONLY place a plan
// name meets the ladder; no reader indexes the vector by plan name (pinned in take-rate-ladder.test.ts).

/** An order's commercial source: the operator's OWN booking (0% fee, always) vs a sale the NETWORK
 *  sourced (referral / discovery / marketplace). PURE. Classified at checkout by
 *  lib/commerce/order-source.ts and collapsed for a disconnected Space by lib/pricing/network-world.ts. */
export type OrderSource = 'self' | 'network'

/** The four SPACE rungs a plan can stand on (ADR-1709, LIVE-754). `paid` is Business and Independent (5%);
 *  `collective` is Collective (3%); `nonprofit` is Non Profit and Non Profit Collective (0); `free` is the
 *  default-deny rung only, since a free Space no longer sells (LIVE-753). */
type TakeRateRung = 'free' | 'paid' | 'collective' | 'network' | 'nonprofit'

/** The rungs in ladder order, top rate first. The enumeration the console and the display readers walk. */
export const TAKE_RATE_RUNGS: readonly TakeRateRung[] = ['free', 'paid', 'collective', 'network', 'nonprofit']

/** The 0% a seller pays on a sale to their OWN audience, at every rung. A RULE, never a stored rate: it
 *  is declared here so the ladder reads as four outcomes (free / paid / nonprofit / own audience) and it
 *  is applied by the `source === 'self'` short-circuit in every fee path, before any rate is read. The
 *  distinction is FED today: lib/commerce/order-source.ts `classifyOrderSource` decides `self` from the
 *  seller's followers, members, contacts and prior buyers (lib/commerce/seller-audience.ts), and
 *  lib/pricing/network-world.ts `effectiveOrderSource` collapses a disconnected Space to `self`. */
export const OWN_AUDIENCE_BPS = 0

/** NETWORK-sourced take-rate (bps) per RUNG (LIVE-230). `self` orders are 0 by rule, so this vector
 *  holds only the network side.
 *
 *  TWO individual (profile) seller rungs sit beside the Space ladder (ADR-914): `memberFree` for a
 *  seller on the free Member tier and `member` for a Crew seller. Their own audience is always 0% on
 *  both; the rungs price only what the network sourced.
 *
 *  ⚠️ `memberFree` was deleted once, under ADR-913, on the reasoning that a free Member could not sell
 *  at all so the rate could never be reached. ADR-914 reversed that rule — selling is free on every
 *  tier and the ladder IS the rate — which makes this rung the single most-charged number in the
 *  product rather than dead config. It is the reference rate the whole ladder descends from. */
export interface NetworkTakeRate {
  /** A free Space, and the default-deny rung for any plan the resolver cannot place. */
  free: number
  /** Business and Independent. */
  paid: number
  /** Collective, its own rung since ADR-1709 (LIVE-754). */
  collective: number
  /** Network, its own rung (SCAN-956): 2% on sales Frequency sends. */
  network: number
  /** A verified Non Profit. */
  nonprofit: number
  /** Individual (profile) seller on the FREE Member tier — the reference rate (ADR-914). */
  memberFree: number
  /** Individual (profile) seller on the paid CREW tier. */
  member: number
  /** The most a finder's fee can be on one purchase, in minor units (ADR-1978). */
  capCents: number
}

/** THE FINDER'S FEE (ADR-1978, owner ruling 2026-11-18). One rate replaces the 5 / 3 / 2 ladder: 10%,
 *  never more than $20, charged once, on the first purchase of a customer Frequency introduced. Every
 *  paying rung and the free Space stand on it; Non Profit pays none. Stored as `finder_bps` and
 *  `finder_cap_cents` on `pricing_settings.take_rate` (editable at /admin/pricing); a row that lacks
 *  them prices at these. */
export const FINDERS_FEE_BPS_DEFAULT = 1000
export const FINDERS_FEE_CAP_CENTS_DEFAULT = 2000

/** Hold a finder's fee to its cap. A cap that is missing or not a positive number is the seeded cap,
 *  never "no cap": a broken setting must not charge a seller more than the published most. PURE. */
export function capFindersFeeCents(feeCents: number, capCents: number | null | undefined): number {
  const cap = typeof capCents === 'number' && Number.isFinite(capCents) && capCents > 0 ? Math.floor(capCents) : FINDERS_FEE_CAP_CENTS_DEFAULT
  if (!Number.isFinite(feeCents) || feeCents <= 0) return 0
  return Math.min(cap, Math.floor(feeCents))
}

/** The seeded default network vector (ADR-1978): ONE finder's fee. The free Space, Business,
 *  Independent, Collective and Network rungs all hold the same 10%; Non Profit and Non Profit Collective
 *  hold 0. It is charged once per customer Frequency introduces, capped at `capCents`, and is 0 on a
 *  Space's own audience and on tips, always. The rung names stay because every reader finds a plan's
 *  rate through `takeRateRungForPlan`; the 5 / 3 / 2 ladder they once held (ADR-1709) is retired.
 *
 *  The personal rungs (`memberFree`, `member`) are DEFAULT-DENY VALUES ONLY: every personal seller is
 *  refused at the payments gate (LIVE-753, lib/pricing/payments-gate.ts), so they price nothing in
 *  practice. An unknown plan lands on `free`, which is the finder's fee, never 0. */
export const NETWORK_TAKE_RATE_DEFAULT: NetworkTakeRate = {
  free: FINDERS_FEE_BPS_DEFAULT,
  paid: FINDERS_FEE_BPS_DEFAULT,
  collective: FINDERS_FEE_BPS_DEFAULT,
  network: FINDERS_FEE_BPS_DEFAULT,
  nonprofit: 0,
  memberFree: 1000,
  member: 800,
  capCents: FINDERS_FEE_CAP_CENTS_DEFAULT,
}

/** THE plan-to-rung map: the one place a Space plan name meets the take-rate ladder (ADR-1709, LIVE-754).
 *  Business and Independent stand on `paid` (Independent is a paid plan like any other, and a
 *  disconnected one collapses to `self` upstream, in effectiveOrderSource, so its rung is never reached
 *  on a network sale). Collective has its own rung. Non Profit and Non Profit Collective are zero. A
 *  legacy label narrows through asSpacePlan first; anything it cannot place is `free`, the HIGHER rate,
 *  so an unknown plan can never buy the paid rate by being misspelled (never under-collect). PURE. */
export function takeRateRungForPlan(plan: SpacePlan | string | null | undefined): TakeRateRung {
  switch (asSpacePlan(plan)) {
    case 'nonprofit':
    case 'nonprofit_collective':
      return 'nonprofit'
    case 'collective':
      return 'collective'
    case 'network':
      return 'network'
    case 'business':
    case 'independent':
      return 'paid'
    default:
      return 'free'
  }
}

/** The network-sourced take-rate bps for a space plan. `self` is 0 by rule and never reaches here. Reads
 *  the plan's RUNG off the vector; a rung an operator override left absent or non-numeric falls back to
 *  the seeded rung, never to `undefined` (→ NaN) and never to 0 (a missing key is not a free ride). PURE. */
export function networkTakeRateBpsForPlan(
  plan: SpacePlan | string | null | undefined,
  rate: NetworkTakeRate = NETWORK_TAKE_RATE_DEFAULT,
): number {
  const rung = takeRateRungForPlan(plan)
  const bps = rate[rung]
  return typeof bps === 'number' && Number.isFinite(bps) ? bps : NETWORK_TAKE_RATE_DEFAULT[rung]
}

/** The bps a SPACE sale settles at, source included: the seller's own audience → OWN_AUDIENCE_BPS (0),
 *  a network-sourced sale → the plan's rung. The four outcomes of the ladder, in one call. PURE. */
export function takeRateBps(
  plan: SpacePlan | string | null | undefined,
  source: OrderSource,
  rate: NetworkTakeRate = NETWORK_TAKE_RATE_DEFAULT,
): number {
  if (source === 'self') return OWN_AUDIENCE_BPS
  return networkTakeRateBpsForPlan(plan, rate)
}

/** THE FOUNDING BUSINESS BUY-DOWN (ADR-1709 owner default: kept for Spaces already in it). A Space with an
 *  active `founding_members` business row carries a lifetime `locked_take_bps` (3%). It can only LOWER a
 *  network rate, never raise one: a Collective (3%) or Non Profit (0) Space keeps its own rung, and a
 *  missing or garbage lock changes nothing. PURE. */
export function foundingBuyDownBps(rungBps: number, lockedTakeBps: number | null | undefined): number {
  if (typeof lockedTakeBps !== 'number' || !Number.isFinite(lockedTakeBps) || lockedTakeBps < 0) return rungBps
  return Math.min(rungBps, lockedTakeBps)
}

/** The stored `pricing_settings.take_rate` fields the vector is assembled from. Declared structurally,
 *  and LOOSELY on purpose: a row written before LIVE-230 carries `network_bps` keyed by PLAN NAME
 *  (`free / business / collective / nonprofit / independent`), and a row written after it carries the
 *  RUNG shape. This is the one type that admits both, so that exactly one function has to know. */
export interface StoredTakeRateFields {
  network_bps?: Partial<Record<string, unknown>> | null
  member_free_bps?: unknown
  member_bps?: unknown
  /** The one finder's fee (ADR-1978), and the most it can be on one purchase. */
  finder_bps?: unknown
  finder_cap_cents?: unknown
}

/** Assemble the operator-resolved vector from a stored `take_rate` blob of ANY vintage (ADR-1978).
 *  Every paying rung and the free rung read the ONE stored `finder_bps`, else the seeded finder's fee.
 *  The retired per-rung numbers a row may still carry under `network_bps` (`paid: 500`,
 *  `collective: 300`, written by migration 20270346005300, and the older plan-named keys) are NOT read:
 *  they were the 5 / 3 / 2 ladder, and reading them would keep charging it after the ruling. Only
 *  `network_bps.nonprofit` still is, because Non Profit keeps its own rate. The cap is
 *  `finder_cap_cents`, else the seeded cap. PURE. */
export function networkTakeRateFromStored(stored: StoredTakeRateFields | null | undefined): NetworkTakeRate {
  const bps = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback
  const vec = stored?.network_bps ?? {}
  const finder = bps(stored?.finder_bps, FINDERS_FEE_BPS_DEFAULT)
  const cap = stored?.finder_cap_cents
  return {
    free: finder,
    paid: finder,
    collective: finder,
    network: finder,
    nonprofit: bps(vec.nonprofit, NETWORK_TAKE_RATE_DEFAULT.nonprofit),
    memberFree: bps(stored?.member_free_bps, NETWORK_TAKE_RATE_DEFAULT.memberFree),
    member: bps(stored?.member_bps, NETWORK_TAKE_RATE_DEFAULT.member),
    capCents: typeof cap === 'number' && Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : FINDERS_FEE_CAP_CENTS_DEFAULT,
  }
}

/** Source-aware application-fee cents for a SPACE sale. `self` → 0 (the hard promise); `network` → the
 *  finder's fee for the plan, held to the cap. PURE (no I/O). Floors fractional cents so the recipient
 *  is never short. */
export function sourceAwareTakeRateCents(
  grossCents: number,
  plan: SpacePlan | string | null | undefined,
  source: OrderSource,
  rate: NetworkTakeRate = NETWORK_TAKE_RATE_DEFAULT,
): number {
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0
  return capFindersFeeCents(Math.floor((grossCents * takeRateBps(plan, source, rate)) / 10000), rate.capCents)
}

/** The individual (profile) seller's NETWORK take-rate bps for their tier: 10% on free Member, 8% on
 *  Crew (ADR-914).
 *
 *  🔴 IT READS THE STRIPE TIER, NEVER THE EFFECTIVE TIER, AND THAT IS LOAD-BEARING (LIVE-224).
 *  Under the new model Crew is also GRANTED by an active paid community membership (LIVE-223,
 *  lib/billing/crew-grants.ts). If a granted Crew inherited this rung, a Space could open a $1
 *  membership tier and hand every buyer 8% instead of 10% — the grant would pay for itself and then
 *  some, and the platform would be funding its own discount. So the question this function asks is
 *  "which rung did this seller PAY US for?", which is `profiles.membership_tier` alone. The narrowing
 *  goes through `billedTier`, which collapses an `EffectiveTier` record to its `stripeTier` — so even
 *  a future caller who hands over the whole resolved record gets the billed rung, not the granted one.
 *  Locked by lib/billing/granted-crew-take-rate.test.ts; if you change this line, that test is the
 *  thing you have to argue with.
 *
 *  Takes the whole rate blob rather than a bare number so a partial operator override can never resolve
 *  to `undefined` → a NaN fee: an absent rung falls back to the seeded rate, never to 0.
 *
 *  🔴 FAIL-SAFE DIRECTION IS THE SELLER'S, NOT OURS. Paid-ness is asked through `isPaid`, the repo's
 *  canonical ALLOW-LIST predicate (crew), so anything unrecognised prices at the HIGHER
 *  free rung. Note `billedTier` (like the `deriveTier` beneath it) alone is NOT enough here: it passes
 *  an unknown label straight through, so a `!== 'free'` test would read a typo as PAID and hand out
 *  the discount. That exact inversion was
 *  written first and caught by the test below; keep the allow-list. That is deliberate and it is the opposite of
 *  the audience check's direction: there, an unproven answer means we do not charge, because the
 *  0%-on-your-own-people promise is public. Here the question is only WHICH published rate applies to a
 *  sale we have already established the network sourced, and quoting the lower rate to a seller whose
 *  tier we could not read would be under-collecting on a sale nobody disputes. PURE. */
export function memberNetworkTakeRateBps(
  sellerTier?: string | null | EffectiveTier,
  rate: NetworkTakeRate = NETWORK_TAKE_RATE_DEFAULT,
): number {
  // 🔴 THE STRIPE RUNG, NOT THE EFFECTIVE TIER (LIVE-224). `billedTier` reads
  // profiles.membership_tier and nothing else. Do not "simplify" it to the resolved tier.
  const paid = isPaid(billedTier(sellerTier))
  const rung = paid ? rate.member : rate.memberFree
  const fallback = paid ? NETWORK_TAKE_RATE_DEFAULT.member : NETWORK_TAKE_RATE_DEFAULT.memberFree
  return typeof rung === 'number' ? rung : fallback
}

/** Source-aware application-fee cents for an individual (profile) seller. `self` → 0 (the hard promise);
 *  `network` → the seller's tier rung (free Member 10%, Crew 8%). PURE. Floors fractional cents so the
 *  seller is never short by rounding. */
export function sourceAwareMemberTakeRateCents(
  grossCents: number,
  source: OrderSource,
  rate: NetworkTakeRate = NETWORK_TAKE_RATE_DEFAULT,
  sellerTier?: string | null | EffectiveTier,
): number {
  if (source === 'self') return 0
  if (!Number.isFinite(grossCents) || grossCents <= 0) return 0
  return capFindersFeeCents(Math.floor((grossCents * memberNetworkTakeRateBps(sellerTier, rate)) / 10000), rate.capCents)
}

/** The monthly take-rate saving (cents) a not-yet-paying space would get on paid Business: the bps
 *  delta (free rate minus the paid Business rate) applied to its trailing monthly processed volume.
 *  PURE (ADR-552, the self-funding trigger). Returns 0 when the delta or the volume is non-positive, so
 *  the "you'd have saved $X" nudge only ever shows a real, positive saving. Floors to whole cents. */
export function monthlyTakeRateSavingsCents(
  trailingVolumeCents: number,
  takeRate: { free_bps: number; business_bps: number },
): number {
  if (!Number.isFinite(trailingVolumeCents) || trailingVolumeCents <= 0) return 0
  const deltaBps = takeRate.free_bps - takeRate.business_bps
  if (deltaBps <= 0) return 0
  return Math.floor((trailingVolumeCents * deltaBps) / 10000)
}

/** The price key a member should be charged at, honoring the founder lock. PURE selection logic
 *  (the actual price id is resolved from the map by the caller). If the member is a founding member
 *  AND a founder variant exists in the catalog for this base+period, return the founder key; else the
 *  public key. The locked_price_id (a concrete Stripe price id) takes precedence over BOTH when set;
 *  this returns the KEY to look up only when there's no explicit locked id. */
export function memberCheckoutPriceKey(opts: {
  base: MemberTierKey
  period: BillingPeriod
  isFoundingMember: boolean
}): string {
  if (opts.isFoundingMember && offersPeriod(opts.base, opts.period)) {
    return priceKey(opts.base, opts.period, true)
  }
  return priceKey(opts.base, opts.period)
}

// ── The CLEAN Stripe catalog (ADR-460; re-tiered ADR-472, docs/PRICING-LADDER-PLAN.md §1a/§1b/§4/§5) ──
// The tier ladder (free / pro / business / nonprofit / organization) is sold as a set of CATALOG ITEMS,
// one Stripe Product each, each carrying FOUR prices: { list, founding } x { month, year }. This is the
// typed catalog the sync (pricing-products.ts) walks and the checkout (space-plan-checkout.ts) resolves.
//
// THE SHAPE (owner strategy, 2026-06-30; re-tiered 2026-06-30 ADR-472):
//   * Every item ships a LIST amount (the visible anchor, e.g. Pro $29) and a lower FOUNDING amount
//     (the real price today, e.g. Pro $19). The founding price is what checkout charges; the list
//     price is the anchor the surface shows it beneath.
//   * Every item ships a MONTHLY and a YEARLY Stripe price. Yearly = TWO MONTHS FREE = 10x monthly
//     (yearlyFromMonthly below is the single source of that math).
//   * The four old Pro add-ons (Marketing / Team / Branding) FOLD INTO TIER DEPTH (ADR-472): a Space
//     buys a TIER (Pro base or Business base), not those add-ons. The Business base is the full-depth
//     team tier. AI Engine is the SOLE remaining metered add-on item (addon_ai), toggled independently
//     on any paid tier. Nonprofit is a FLAT $39/mo item (ADR-811), not per-seat; Organization is its own item.
//   * The marketing/team/branding add-on CATALOG items + their per-seat Team handling are RETIRED here
//     (see RETIRED_CATALOG_KEYS); their legacy price keys stay resolvable for grandfathered rows. The
//     loadout picker, the persona strip and the pricing page read the live keys below, and the base a
//     checkout buys is chosen per plan in space-plan-checkout.ts. ADR-472's promised Tier x Mode
//     surfaces were overtaken by ADR-552 and ADR-811 and are not planned (ADR-1247).
//
// The price-row KEY namespace is `<item>_<interval>` (interval month|year), e.g. pro_base_month,
// business_base_year, addon_ai_month, nonprofit_seat_month, organization_year. Each KEY resolves to a
// synced Stripe price id in pricing_stripe_prices; the founding KEY is the one CHARGED, and the LIST
// anchor is synced under `<item>_<interval>_list` so the surface reads the anchor amount/id from one
// source.

/** A subscription billing interval (Stripe's own vocabulary; distinct from the legacy BillingPeriod
 *  monthly|annual used by the member-tier key axis). PURE. */
export type BillingInterval = 'month' | 'year'

export const BILLING_INTERVALS: readonly BillingInterval[] = ['month', 'year']

/** The catalog item keys (ADR-552, re-opened for Collective by ADR-1709): the Business base, the
 *  Collective base, the extra member Space a Collective adds, Non Profit Collective, the sole metered
 *  AI add-on, and the nonprofit licensed seat. Each is one Stripe Product with list + founding x month + year prices.
 *  The former Pro base, Organization plan, and marketing/team/branding add-on items are RETIRED (folded
 *  into the Business tier); see RETIRED_CATALOG_KEYS. */
export const CATALOG_ITEM_KEYS = [
  'business_base',
  'collective_base',
  'collective_space',
  'nonprofit_collective',
  'network_base',
  'network_chapter',
  'nonprofit_network',
  'nonprofit_network_chapter',
  'network_site',
  'network_site_mid',
  'network_site_high',
  'network_site_unbranded',
  'independent_base',
  'addon_ai',
  'addon_custom_domain',
  'nonprofit_seat',
] as const

export type CatalogItemKey = (typeof CATALOG_ITEM_KEYS)[number]

/** Narrow an arbitrary value to a known catalog item key, or null (default-deny). PURE. */
export function asCatalogItemKey(raw: string | null | undefined): CatalogItemKey | null {
  return (CATALOG_ITEM_KEYS as readonly string[]).includes(raw ?? '') ? (raw as CatalogItemKey) : null
}

/** A catalog item's per-interval amounts. `listCents` is the visible anchor; `foundingCents` is the
 *  real price charged today (the grandfathered rate). */
export interface CatalogAmounts {
  listCents: number
  foundingCents: number
}

/** A full catalog item: its label, whether it is a per-seat (quantity) item, and the month + year
 *  amount grids. PURE data. */
export interface CatalogItem {
  key: CatalogItemKey
  label: string
  /** True for items billed per licensed seat (Team, Nonprofit seat): checkout sets a quantity. */
  perSeat: boolean
  /** PLACEHOLDER: the amounts here are a stand-in the owner has not set yet. The catalog SYNC SKIPS a
   *  placeholder item — no Stripe product/price is minted — so `resolveLoadoutPriceId` stays null and the
   *  item is genuinely inert (never charged). To go live: set the real amount, remove this flag, re-sync. */
  placeholder?: boolean
  /** The month amounts (list anchor + founding charged). */
  month: CatalogAmounts
  /** The year amounts, two months free (10x monthly). */
  year: CatalogAmounts
}

/** Yearly amount from a monthly one: TWO MONTHS FREE (10x monthly), the single source of the annual
 *  math (PRICING-LADDER-PLAN §1a). PURE. Floors to whole cents (monthly amounts are whole cents, so
 *  10x is exact, but the floor keeps it robust to any future fractional input). */
/** Months free on an annual plan. THE number, exported so the sentence a member reads and the
 *  amount Stripe charges are computed from one constant.
 *
 *  They were not. `annualDiscountNote` read the operator knob `annual_discount.months_free`
 *  (settable at /admin/pricing) while this function hardcoded 10x. They agreed only because the
 *  default happened to be 2 -- so the first operator to run a "3 months free" promo would have
 *  published that sentence on every plan card and in the pricing FAQ while checkout kept billing
 *  ten months. A member quoted 25% off and charged 16.7%. */
export const ANNUAL_MONTHS_FREE: number = 2

/** Yearly amount from a monthly one: ANNUAL_MONTHS_FREE months free, the single source of the
 *  annual math (PRICING-LADDER-PLAN §1a). PURE. Floors to whole cents (monthly amounts are whole
 *  cents, so the multiple is exact, but the floor keeps it robust to any future fractional input). */
export function yearlyFromMonthly(monthlyCents: number): number {
  if (!Number.isFinite(monthlyCents) || monthlyCents <= 0) return 0
  return Math.floor(monthlyCents * (12 - ANNUAL_MONTHS_FREE))
}

/** The MONTHLY rate a yearly amount represents: the exact inverse of yearlyFromMonthly (two months
 *  free, so a year bills ten months). PURE. Use this, never `/12`, to normalize a yearly Stripe amount
 *  back to the rate the plan is locked at: a $190/yr founder is locked at $19/mo, which is the rate they
 *  keep if they ever switch to monthly. Dividing by 12 would record $15.83, a rate we never promised and
 *  never charge. Rounds to whole cents. Returns 0 for a non-positive / non-finite input. */
export function monthlyFromYearly(yearlyCents: number): number {
  if (!Number.isFinite(yearlyCents) || yearlyCents <= 0) return 0
  return Math.round(yearlyCents / 10)
}

/** Build a CatalogItem's month + year grids from a monthly list + monthly founding amount, deriving
 *  both yearly amounts as two months free. PURE. */
function amountsFromMonthly(listMonthlyCents: number, foundingMonthlyCents: number): {
  month: CatalogAmounts
  year: CatalogAmounts
} {
  return {
    month: { listCents: listMonthlyCents, foundingCents: foundingMonthlyCents },
    year: {
      listCents: yearlyFromMonthly(listMonthlyCents),
      foundingCents: yearlyFromMonthly(foundingMonthlyCents),
    },
  }
}

// The CLEAN catalog (ADR-460; the five-tier ladder ADR-1709; the Collective / Network split 2026-10-16).
// Monthly amounts: Business $49 (selling starts here), Collective $149 list with a $99 Founding intro
// (owner 2026-10-19, a standing per-item offer: lib/pricing/beta.ts FOUNDING_OPEN_ITEMS), an extra
// member Space $29 for Collectives that already run member Spaces, Non Profit $39 FLAT, Non Profit
// Collective $119, Network $299 plus $59 a chapter, three at the least (lib/pricing/plans.ts NETWORK_PLAN, ADR-1817), Independent $249 hand-sold,
// Vera AI +$20 (included in Collective and Network); operator seats are not sold (ADR-1810). Yearly derives as two months
// free. Every item but Collective carries founding == list (no beta rate): the $19/$49 beta anchors
// closed on 2026-08-17 (ADR-1060, ADR-1067), and a founding amount here mints a second, immutable
// Stripe Price. The marketing/team/branding add-on items stay RETIRED (their depth folds into the
// Business base, ADR-472).
const CATALOG: Record<CatalogItemKey, CatalogItem> = {
  business_base: {
    key: 'business_base',
    label: 'Frequency Business',
    perSeat: false,
    // Business is where selling starts (ADR-1709): every money path, the full toolkit, two seats.
    // Collective adds member Spaces and the network; white-label is INDEPENDENT.
    //
    // 🔴 NO FOUNDING RATE, BY OWNER DECISION 2026-08-17 (ADR-1067). This carried $19 founding under the
    // $29 list, from the 2026-07-24 ladder. The owner's instruction is that exactly ONE beta offer exists
    // and it is COLLECTIVE's: an unlisted rate they grant by hand. Everything else is normal pricing. A
    // founding amount here is not a harmless leftover — `catalogItemHasFoundingRate` mints a second Stripe
    // Product from it, and Stripe Prices are IMMUTABLE, so an unwanted $19 minted once can only be
    // archived, never edited. founding == list is how an item says "no beta rate" (the same shape
    // Independent, Non Profit and Vera AI already use); the founding KEY still resolves, to the standard
    // product at the standard amount.
    //
    // ⚠️ This does NOT touch anyone already locked at $19. A lock is a RECORD on the subscription, read
    // back by space-subscriptions-reconcile.ts and founding-payment.ts, not a lookup into this table —
    // which is why those tests keep their 1900 fixtures.
    ...amountsFromMonthly(4900, 4900), // $49/mo, no founding rate (ADR-1438, kept by ADR-1709)
  },
  collective_base: {
    // COLLECTIVE (ADR-1709; split 2026-10-16): the rung above Business for separate groups that
    // partner (a partner hub, a shared calendar, cross-listing). Vera AI is included, the network fee
    // is the 3% rung. A Collective that already ran member Spaces keeps them (more ride
    // `collective_space`). Re-opened at $149 after ADR-1438 retired the old $79 item; Stripe Prices
    // are immutable, so the sync mints new prices at this amount and the old ones stay resolvable for
    // reconciliation. Sold only while `plan_collective_enabled` is on (OWN-096). The $99 Founding
    // intro is charged while `collective_base` sits in FOUNDING_OPEN_ITEMS (lib/pricing/beta.ts).
    key: 'collective_base',
    label: 'Frequency Collective',
    perSeat: false,
    ...amountsFromMonthly(14900, 9900), // $149/mo list, $99 Founding intro (owner 2026-10-06, confirmed 2026-10-19)
  },
  collective_space: {
    // An extra member Space under a Collective beyond the three included (ADR-1709, ADR-1817). Per Space, so a
    // quantity item: checkout sets how many extra Spaces the Collective carries.
    key: 'collective_space',
    label: 'Collective member Space',
    perSeat: true,
    ...amountsFromMonthly(2900, 2900), // $29/mo per extra member Space
  },
  nonprofit_collective: {
    // Non Profit Collective (ADR-1709): the Collective toolkit for a verified 501(c)(3), 0% network fee.
    key: 'nonprofit_collective',
    label: 'Frequency Non Profit Collective',
    perSeat: false,
    ...amountsFromMonthly(11900, 11900), // $119/mo flat
  },
  network_base: {
    // NETWORK (SCAN-980, repriced 2026-10-20): one owner running many chapters, the rung above Collective.
    // The Partner Network is priced as $299 plus $59 a chapter (NETWORK_PLAN, ADR-1817); the starting price covers the
    // first three chapters, more ride `network_chapter`. Vera AI is included, the network fee is the 2% rung.
    // The Founding offer (a year for nine months, first year) is a one-time coupon on the first yearly
    // invoice, so founding == list here and no second price is minted.
    key: 'network_base',
    label: 'Frequency Network',
    perSeat: false,
    ...amountsFromMonthly(NETWORK_PLAN.monthlyCents, NETWORK_PLAN.monthlyCents),
  },
  network_chapter: {
    // A chapter past the three a Network's starting price includes, up to 25 (SCAN-980). A quantity item.
    key: 'network_chapter',
    label: 'Network location',
    perSeat: true,
    ...amountsFromMonthly(NETWORK_PLAN.extraChapterCents, NETWORK_PLAN.extraChapterCents),
  },
  nonprofit_network: {
    // The Network for a verified 501(c)(3) (SCAN-1008). The plan is still `network`; only the base differs.
    key: 'nonprofit_network',
    label: 'Frequency Non Profit Network',
    perSeat: false,
    ...amountsFromMonthly(NETWORK_PLAN.nonprofitMonthlyCents, NETWORK_PLAN.nonprofitMonthlyCents),
  },
  nonprofit_network_chapter: {
    // A chapter past the three included, for a verified 501(c)(3) Network. Stored as `network_chapter`.
    key: 'nonprofit_network_chapter',
    label: 'Non Profit Network location',
    perSeat: true,
    ...amountsFromMonthly(NETWORK_PLAN.nonprofitExtraChapterCents, NETWORK_PLAN.nonprofitExtraChapterCents),
  },
  network_site: {
    // A client website a Network resells (ADR-1816), sites 1 to 10. A quantity item on the Network's subscription;
    // the site count is split across the three ladder rungs by lib/collective/client-site-billing.ts.
    key: 'network_site',
    label: 'Network client site (1 to 10)',
    perSeat: true,
    ...amountsFromMonthly(NETWORK_SITE_PLAN.tiers[0].cents, NETWORK_SITE_PLAN.tiers[0].cents),
  },
  network_site_mid: {
    key: 'network_site_mid',
    label: 'Network client site (11 to 25)',
    perSeat: true,
    ...amountsFromMonthly(NETWORK_SITE_PLAN.tiers[1].cents, NETWORK_SITE_PLAN.tiers[1].cents),
  },
  network_site_high: {
    key: 'network_site_high',
    label: 'Network client site (26 and up)',
    perSeat: true,
    ...amountsFromMonthly(NETWORK_SITE_PLAN.tiers[2].cents, NETWORK_SITE_PLAN.tiers[2].cents),
  },
  network_site_unbranded: {
    key: 'network_site_unbranded',
    label: 'Network client site badge removal',
    perSeat: true,
    ...amountsFromMonthly(NETWORK_SITE_PLAN.badgeRemovalCents, NETWORK_SITE_PLAN.badgeRemovalCents),
  },
  addon_ai: {
    key: 'addon_ai',
    // Vera AI (the owner's 2026-07 pricing overhaul name; Vera is the ONE system voice, ADR-231): the
    // AI add-on that turns the community's signals into live matches + next-best actions (the Resonance
    // Engine machinery under the hood). The internal key stays `addon_ai` (an identifier; renaming it
    // buys only grandfather/webhook churn); only the label is user-facing (ADR-590).
    label: 'Frequency Vera AI (add-on)',
    perSeat: false,
    ...amountsFromMonthly(2000, 2000), // +$20, the sole cross-tier optional add-on (ADR-552/590)
  },
  addon_custom_domain: {
    // CUSTOM DOMAIN (owner ruling 2026-10-06 21:44, LIVE-821): your Space site on your own domain is a
    // flat monthly add-on on Business ($49 + $19 = $68) and included with Collective, the upsell. The
    // entitlement side is spaceHasCustomDomain (lib/pricing/plans.ts).
    key: 'addon_custom_domain',
    label: 'Frequency Custom Domain (add-on)',
    perSeat: false,
    ...amountsFromMonthly(1900, 1900), // +$19/mo on Business, included with Collective (LIVE-821)
  },
  independent_base: {
    // Independent (ADR-811): everything in Collective plus your own brand + custom domain, standalone and
    // OFF the network (standard SaaS pricing, no network take-rate). No founding discount (founding == list).
    key: 'independent_base',
    label: 'Frequency Independent',
    perSeat: false,
    ...amountsFromMonthly(24900, 24900), // $249/mo flat, standalone white-label
  },
  nonprofit_seat: {
    // FLAT nonprofit (ADR-811): $39/mo, never per seat. The internal key stays `nonprofit_seat` (a legacy
    // identifier; the DB item_key + retired-key plumbing key off it) but the plan is NOT per-seat anymore
    // — perSeat:false makes the seat machinery inert for it. Verified 501(c)(3), donations built in.
    key: 'nonprofit_seat',
    label: 'Frequency Non Profit',
    perSeat: false,
    ...amountsFromMonthly(3900, 3900), // $39/mo flat (ADR-811), full Collective toolkit, verified 501c3
  },
}

/** Read a catalog item by key (PURE). Returns the typed item for a known key. */
export function catalogItem(key: CatalogItemKey): CatalogItem {
  return CATALOG[key]
}

/** The whole catalog as an ordered array (PURE), the list the sync walks. */
export function catalogItems(): readonly CatalogItem[] {
  return CATALOG_ITEM_KEYS.map((k) => CATALOG[k])
}

/** The amounts grid for an item + interval (PURE). */
export function catalogAmounts(key: CatalogItemKey, interval: BillingInterval): CatalogAmounts {
  const item = CATALOG[key]
  return interval === 'month' ? item.month : item.year
}

/** The `pricing_stripe_prices` key for a catalog item + interval, optionally the LIST-anchor variant.
 *  PURE. The FOUNDING price (the one charged) is the plain key `<item>_<interval>`; the list anchor is
 *  synced under `<item>_<interval>_list` so the surface can resolve the anchor amount/id without a
 *  second source. E.g. catalogPriceKey('pro_base','month') = 'pro_base_month';
 *  catalogPriceKey('pro_base','month',true) = 'pro_base_month_list'. */
export function catalogPriceKey(key: CatalogItemKey, interval: BillingInterval, list = false): string {
  return `${key}_${interval}${list ? '_list' : ''}`
}

/** Every catalog price-row key the sync produces: for each item, both intervals, both the founding
 *  (charged) and list (anchor) variants. PURE. */
export function allCatalogPriceKeys(): string[] {
  const keys: string[] = []
  for (const key of CATALOG_ITEM_KEYS) {
    for (const interval of BILLING_INTERVALS) {
      keys.push(catalogPriceKey(key, interval, false)) // founding (charged)
      keys.push(catalogPriceKey(key, interval, true)) // list (anchor)
    }
  }
  return keys
}

// ── Add-on item key -> entitlement add-on key bridge (ADR-460; re-tiered ADR-472) ─────────────────
// The webhook maps each subscription item's catalog item key to the ENTITLEMENT add-on key the
// resolver consumes (lib/pricing/plans.ts AddonKey). Base/seat/org are TIER-level (no add-on key); the
// sole metered add-on item (addon_ai) maps to the only AddonKey, 'ai'.

/** The entitlement add-on key ('ai' | 'custom_domain') a catalog item maps to, or null for tier-level items (pro_base,
 *  business_base, nonprofit_seat, organization). PURE. The string is an AddonKey from
 *  lib/pricing/plans.ts (kept loose here to avoid a circular import; callers narrow with asAddonKey). */
export function addonKeyForCatalogItem(key: CatalogItemKey): 'ai' | 'custom_domain' | null {
  if (key === 'addon_ai') return 'ai'
  if (key === 'addon_custom_domain') return 'custom_domain'
  return null
}

// ── RETIRED legacy catalog keys (kept resolvable for legacy rows · ADR-460/472; collapsed ADR-552) ─
// Every retired key is kept RESOLVABLE (never deleted) so a legacy `pricing_stripe_prices` row + a member
// already locked to one of those price ids still RESOLVE:
//   1. The pre-ladder per-plan tiers (practitioner / organization / whitelabel) on the legacy
//      KEY axis (practitioner_monthly, organization_monthly, whitelabel_monthly), plus the SUPPORTER
//      member-tier keys (supporter_monthly / supporter_annual + their _founder variants). Supporter is
//      off the sellable ladder for good (ADR-878, after ADR-458 retired it as a tier), so the sync no
//      longer mints its prices; the keys stay resolvable here so a grandfathered subscription or a
//      locked_price_id pointing at one still resolves instead of 404-ing at renewal.
//   2. The retired CATALOG items whose depth folded into the Business tier (ADR-552): the former Pro base
//      and Organization plan, plus the ADR-472 Marketing / Team / Branding add-on items
//      (pro_base_*, organization_*, addon_marketing_*, addon_team_*, addon_branding_* on the catalog KEY
//      axis, both founding + _list variants).
// The sync no longer CREATES any of these (they are absent from CATALOG_ITEM_KEYS / SPACE_PLAN_KEYS), but
// it ARCHIVES (never deletes) the rows, and loadStripePriceMap still returns them so resolveStripePriceId
// works for a grandfathered row.

/** The retired add-on catalog ITEM keys (ADR-472): Marketing / Team / Branding, folded into the
 *  Business tier depth. Kept resolvable for any legacy subscription row; never synced. */
export const RETIRED_ADDON_ITEM_KEYS: readonly string[] = ['addon_marketing', 'addon_team', 'addon_branding']

/** The retired CATALOG item keys on the catalog price-key axis (ADR-552): the former Pro base and
 *  Organization plan (folded into Business), the ADR-472 add-on items, and the $12 operator seat
 *  (ADR-1810: an old plan that crept back; seats are included per tier, never sold). Kept resolvable
 *  for any legacy subscription row; never synced, and the sync ARCHIVES its Stripe prices. */
const RETIRED_CATALOG_ITEM_KEYS: readonly string[] = [
  'pro_base',
  'organization',
  'operator_seat',
  ...RETIRED_ADDON_ITEM_KEYS,
]

/** The retired LEGACY per-plan bases + the periods they offered (ADR-552): practitioner had monthly +
 *  annual; organization + whitelabel were monthly-only. Kept resolvable on the `<plan>_<period>` axis. */
const RETIRED_LEGACY_PLAN_PERIODS: Record<string, readonly BillingPeriod[]> = {
  practitioner: ['monthly', 'annual'],
  organization: ['monthly'],
  whitelabel: ['monthly'],
}

/** The legacy catalog price keys that are RETIRED (no longer synced) but kept resolvable for legacy
 *  rows + locked price ids. PURE. Used by the sync to ARCHIVE (not delete) the rows it no longer
 *  refreshes. */
export const RETIRED_CATALOG_KEYS: readonly string[] = (() => {
  const keys: string[] = []
  // The retired MEMBER-tier keys (ADR-878): Supporter offered monthly + annual, and the founder lock
  // applies to personal tiers, so all four variants stay resolvable.
  for (const period of ['monthly', 'annual'] as const) {
    keys.push(`supporter_${period}`)
    keys.push(`supporter_${period}_founder`)
  }
  // The retired legacy per-plan price keys (`<plan>_<period>` + founder variant).
  for (const [base, periods] of Object.entries(RETIRED_LEGACY_PLAN_PERIODS)) {
    for (const period of periods) {
      keys.push(`${base}_${period}`)
      keys.push(`${base}_${period}_founder`)
    }
  }
  // The retired CATALOG items (Pro base, Organization, the operator seat, and the Marketing/Team/Branding add-ons), both
  // intervals + both the founding and the _list anchor variant (matching catalogPriceKey's namespace).
  for (const item of RETIRED_CATALOG_ITEM_KEYS) {
    for (const interval of BILLING_INTERVALS) {
      keys.push(`${item}_${interval}`)
      keys.push(`${item}_${interval}_list`)
    }
  }
  return keys
})()
