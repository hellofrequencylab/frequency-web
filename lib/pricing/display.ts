// PRICING DISPLAY — the PURE shaping of the operator-editable pricing VALUES (cents, periods) into
// the rows the member-upgrade + space-plan UIs render (Pricing P3, ADR-362/363). No Supabase/Next/
// Stripe here, so it is trivially unit-testable; the IO (getPricingValues) lives at the call site
// and is handed in. The point: the surfaces show what the operator set at /admin/pricing, never a
// hardcoded price, and the "is this sellable right now" decision is layered ON TOP by the caller via
// billingLive() + the per-tier/plan switch (everything ships OFF, so OFF renders a tasteful disabled
// "coming soon" CTA, never a broken button).
//
// Voice: plain, no em dashes (CONTENT-VOICE §10). Labels come from the naming canon (Crew, Business,
// Non Profit).

import { ANNUAL_MONTHS_FREE } from '@/lib/billing/pricing-keys'
import { formatPriceCents } from '@/lib/commerce/types'
import type { PricingDefaults, TierPrice } from './settings'
import { SPACE_PLAN_LABEL, type SpacePlan } from './plans'
import { foundingOpenForPlan } from './beta'
import { yearlyFromMonthly } from '@/lib/billing/pricing-keys'

/** The paid Space plans we ADVERTISE, in ladder order (ADR-811). `free` is the baseline, not a paid
 *  row. Keyed to the `pricing_settings.plan.*` VALUE shape, so every advertised Space tier has a
 *  display row.
 *
 *  🔴 THIS IS THE ONE LIST EVERY PUBLIC PRICING SURFACE DERIVES FROM. spacePlanRows maps it, and
 *  pricing-grid's spaceOfferings maps that, which is in turn what /pricing (cards, comparison grid,
 *  FAQ, meta description, JSON-LD Offers), /llms.txt and /llms-full.txt all read. Add a plan here and
 *  it appears on every one of them; take it off and it disappears from every one of them. No public
 *  surface may keep its own copy of the ladder.
 *
 *  ADVERTISED, not "paid": it is deliberately narrower than SPACE_PLANS minus `free`. INDEPENDENT is
 *  a real, sellable, paid tier that is NOT on this list (owner ruling, 2026-09-08, LIVE-227): the
 *  standalone white-label site it is sold on is not finished, so the tier is sold by hand instead of
 *  advertised. Its catalog item, its Stripe prices, and its entitlement depth are all untouched, so a
 *  hand-sold Space still gets exactly what it pays for. The list was named PAID_SPACE_PLANS until
 *  that ruling, which is a name that invites putting a paid-but-unadvertised plan back on it.
 *
 *  COLLECTIVE IS BACK ON IT (ADR-1709, LIVE-759): the five-tier ladder re-opened it as the rung above
 *  Business, its checkout is live, and the owner ruled that public pages name it from this row on.
 *  NON PROFIT COLLECTIVE stays off the list: it is sold, but a reader meets it as a line under Non
 *  Profit rather than as a column of its own. */
/** Plans shown on every public ladder AFTER the advertised ones, quoted rather than sold through
 *  checkout: Network (SCAN-961), until its Stripe price exists. Their card reads "from" and talks. */
export const QUOTED_SPACE_PLANS = ['network'] as const satisfies readonly SpacePlan[]

export const ADVERTISED_SPACE_PLANS: readonly Exclude<SpacePlan, 'free' | 'network'>[] = [
  'business',
  'collective',
  'nonprofit',
]

/** Cents to a plain price label, e.g. 900 -> "$9", 950 -> "$9.50". Whole dollars drop the cents.
 *  USD only (mirrors the membership join card). PURE.
 *
 *  ONE rule, not seven. This body used to be a verbatim copy of the formatter in lib/commerce/types.ts,
 *  and six more copies of it lived under five other names (B5 dead-code sweep, 2026-09-04). They
 *  agreed by luck; the seventh, lib/finance/dashboard.ts, did not ("$25.00"). Every pricing surface
 *  now delegates to formatPriceCents, so a change to the house price format lands everywhere at once.
 *  The signature stays USD-only on purpose: pricing_settings has no currency column. */
export function formatCents(cents: number): string {
  return formatPriceCents(cents)
}

/** One row in a price ladder the UI maps over (a member tier or a space plan). */
export interface PriceRow {
  /** The stable key for this row (the tier/plan name: 'crew' | 'practitioner' | ...). */
  key: string
  /** The naming-canon label (Crew, Practitioner, White-label, ...). */
  label: string
  /** Monthly price label, e.g. "$9". */
  monthly: string
  /** Annual price label, or null when the row is monthly-only. */
  annual: string | null
  /** The MONTHLY list-anchor label (ADR-463), e.g. "$12", or null when there is no anchor. The monthly
   *  price is the founding price the anchor sits under. */
  list: string | null
  /** Raw cents, for callers that need to compute (e.g. annual savings). */
  monthlyCents: number
  annualCents: number | null
  listCents: number | null
}

/** Build a display row from a raw TierPrice + its key/label. PURE. */
export function priceRow(key: string, label: string, price: TierPrice): PriceRow {
  // The list anchor only reads when it is strictly above the founding (monthly) price; an absent or
  // equal/lower anchor renders as no anchor (the monthly is shown plainly).
  const hasAnchor = price.list_cents != null && price.list_cents > price.monthly_cents
  return {
    key,
    label,
    monthly: formatCents(price.monthly_cents),
    annual: price.annual_cents != null ? formatCents(price.annual_cents) : null,
    list: hasAnchor ? formatCents(price.list_cents as number) : null,
    monthlyCents: price.monthly_cents,
    annualCents: price.annual_cents ?? null,
    listCents: hasAnchor ? (price.list_cents as number) : null,
  }
}

/** The PAID member tiers as display rows, in ladder order. Today that is exactly ONE row, Crew: the
 *  member ladder is Member (free) and Crew (ADR-878), and free is the baseline, not a priced row.
 *  Supporter is not here and cannot be: it left the sellable ladder (ADR-878, after ADR-458 retired it
 *  as a tier), and `values.tier` no longer carries a Supporter price to shape. PURE — pass the resolved
 *  pricing values (getPricingValues()). */
export function memberTierRows(values: PricingDefaults): PriceRow[] {
  // 🔴 CREW IS PAY-WHAT-YOU-WANT, so its amount is a FLOOR and must read as one. Every surface that
  // renders this row was quoting it as "the price" for an offer that has none. `from` is prefixed here,
  // at the single row builder, so no caller has to remember and none can forget.
  const row = priceRow('crew', 'Crew', values.tier.crew)
  return [{ ...row, monthly: `from ${row.monthly}`, annual: row.annual ? `from ${row.annual}` : row.annual }]
}

/** The prices a surface should SHOW for a plan given the beta window (ADR-880). The display twin of
 *  lib/pricing/beta.ts effectiveCatalogAmounts, and for the same reason: the table must resolve a price
 *  the way the checkout charges it, or the page quotes a number the checkout will not take. PURE.
 *
 *  DURING the beta window the row is unchanged: the beta `monthly_cents` under its `list_cents` anchor.
 *  ON/AFTER the cutover the checkout switches to the LIST price key (space-plan-checkout.ts
 *  resolveLoadoutPriceId reads `!isBetaPricingActive()`), so the list BECOMES the price: it moves into
 *  `monthly_cents`, the anchor is dropped (nothing to cross out; we do not strike a number we now
 *  charge), and the annual re-derives from it through yearlyFromMonthly, the single source of the
 *  two-months-free math the catalog itself uses. A plan with no anchor (Non Profit) never moves. */
export function effectiveTierPrice(price: TierPrice, betaActive: boolean): TierPrice {
  if (betaActive) return price
  const list = price.list_cents
  if (list == null || list <= price.monthly_cents) return price // no beta anchor: nothing reverts
  const { list_cents: _anchor, ...rest } = price
  return {
    ...rest,
    monthly_cents: list,
    annual_cents: price.annual_cents == null ? null : yearlyFromMonthly(list),
  }
}

/** The ADVERTISED space plans as display rows, in ladder order: Business, Collective, Non Profit
 *  (ADR-811, narrowed by the 2026-09-08 ruling in ADVERTISED_SPACE_PLANS). PURE. 'free' is the
 *  baseline and is rendered by the caller, not part of the paid ladder here. Labels come from the
 *  naming canon (SPACE_PLAN_LABEL), so a rename lands in one place.
 *
 *  Whether a row shows a crossed-out anchor is DERIVED from its own values (priceRow: an anchor reads
 *  only when `list_cents` is strictly above `monthly_cents`), so Business and Collective render their
 *  beta rate under a list while Non Profit renders a single price. No tier can claim a discount the
 *  config does not carry.
 *
 *  `betaActive` is REQUIRED by the caller (ADR-880), because this ladder had no clock: the anchor rule
 *  is only "list is above monthly", which stays permanently true after the cutover while the checkout
 *  has already moved to list. Pass the SAME answer the checkout asks (isBetaPricingActive()). */
export function spacePlanRows(values: PricingDefaults, betaActive: boolean): PriceRow[] {
  // Per plan, not per page: Collective's Founding intro stays open after the beta window closes
  // (foundingOpenForPlan), so its row keeps the struck list anchor while Business reads list alone.
  return ADVERTISED_SPACE_PLANS.map((plan) =>
    priceRow(plan, SPACE_PLAN_LABEL[plan], effectiveTierPrice(values.plan[plan], foundingOpenForPlan(plan, betaActive))),
  )
}

/** The plain yearly-billing line for the operator-set annual discount, e.g. "Yearly is two months free."
 *  PURE. Reads the months-free knob so a change to the discount reflows the sentence. */
export function annualDiscountNote(values: PricingDefaults): string {
  // Reads the BILLING constant, not values.annual_discount.months_free. The knob is settable at
  // /admin/pricing but nothing on the charging path consumes it: yearlyFromMonthly owns the
  // annual math. Quoting from the knob meant a promo could change every price card and the FAQ
  // without changing a single invoice. `values` stays in the signature because the other notes in
  // this module take it and callers pass one object; the parameter is intentionally unused here.
  void values
  return yearlyNote()
}

/** The yearly line with no settings to read: "Yearly is two months free.", from ANNUAL_MONTHS_FREE, the
 *  constant yearlyFromMonthly bills by. For a surface that has no PricingDefaults in hand. PURE. */
export function yearlyNote(): string {
  const months = ANNUAL_MONTHS_FREE
  if (months <= 0) return 'Monthly or yearly.'
  return `Yearly is ${months === 2 ? 'two' : months === 1 ? 'one' : String(months)} month${months === 1 ? '' : 's'} free.`
}

/** The short tag beside a Yearly switch: "2 months free", or '' when yearly saves nothing. Read from
 *  ANNUAL_MONTHS_FREE, never typed (LIVE-2754). PURE. */
export function yearlyTag(): string {
  const months = ANNUAL_MONTHS_FREE
  return months > 0 ? `${months} month${months === 1 ? '' : 's'} free` : ''
}

/** The plain trial line for the operator-set trial length, e.g. "14-day free trial." Null when the
 *  operator has set no trial (never invent one). PURE. */
export function trialNote(values: PricingDefaults): string | null {
  const days = values.trial.days
  return days > 0 ? `${days}-day free trial.` : null
}

/** A take-rate in basis points as a plain percent label, e.g. 500 -> "5%", 0 -> "0%". PURE. */
export function formatBps(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '0%'
  const pct = bps / 100
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`
}
