// PRICING COPY MODEL — the PURE shaping of the marketing/AIO pricing surfaces (the "by who you are"
// loadout strip, the interpolable price strings every FAQ answer reads, and the answer-engine ladder
// summary /llms.txt and /llms-full.txt print).
//
// THIS IS NOT A SECOND LADDER (Phase 5, ADR-916). lib/pricing/pricing-grid.ts is THE derived model:
// every offering, every rate, every comparison cell is resolved there from the gates, the meters, the
// entitlement key sets, and the operator-editable config. This module READS it (pricingTiers and
// pricingLadderSummary both build on spaceOfferings / allOfferings) and adds only the copy the grid does
// not carry. It used to type its own take-rate strings, which is how the answer-engine corpus published
// a fee ladder /pricing had already stopped showing.
//
// PRICES come from the catalog (lib/billing/pricing-keys.ts CATALOG, surfaced through
// lib/pricing/catalog-config.ts), defaulting to the CODE amounts so a static caller needs no DB read. A
// caller that CAN reach the operator's config (the llms routes, which already read the DB) passes it in,
// so an edit at /admin/pricing moves the published ladder in the same revalidation it moves /pricing.
//
// PURE + framework-independent (no React / Stripe / Supabase / Next), so it is trivially unit-testable.
//
// VOICE NOTE (CONTENT-VOICE §10): every string here is plain, honest, skeptic-proof, names what the
// thing is, never narrates the reader's feelings, makes no health claim, and uses NO em dashes. The
// money is the offer; the numbers carry the weight.

import { OPERATOR_START_HREF } from '@/lib/site'
import {
  catalogConfigByKey,
  defaultCatalogConfig,
  PWYW_CONFIG_DEFAULT,
  type ResolvedCatalogItem,
} from './catalog-config'
import {
  computeLoadoutTotal,
  formatLoadoutCents,
  type LoadoutTotal,
} from './loadout'
import { ADDON_ENTITLEMENT_KEYS, NETWORK_PLAN, SPACE_PLAN_LABEL, networkCheckoutOpen, networkFoundingYearCents, planEntitlementKeys, type AddonKey, type SpacePlan } from './plans'
import { mergeGate, type FeatureGateOverrides } from './gates'
import { PLACEHOLDER_MEMBER_PRICE_CENTS } from './feature-tiers'
import { isBetaPricingActive, effectiveCatalogAmounts, foundingOpenFor, networkFoundingOpen } from './beta'
import { PRICING_DEFAULTS, type PricingDefaults } from './defaults'
// The approved copy spine, which deliberately lives in a LEAF module (ADR-1368). Imported here only
// so this module can read it (pricingLadderSummary) and re-export it for existing callers.
import { PLAN_STORY } from './plan-story'
import { addonAvailability, allOfferings, spaceOfferings, type Offering, type PricingGridInput } from './pricing-grid'
import {
  type BillingInterval,
  type CatalogAmounts,
  type CatalogItemKey,
  yearlyFromMonthly,
} from '@/lib/billing/pricing-keys'

// ── A money amount rendered both intervals (the table + strip show monthly with a yearly toggle) ─────

/** A price rendered at both intervals, with the list anchor and the founding (charged) amount each. All
 *  cents, plain. The page toggles which interval is shown; both are computed once, statically. */
interface DualPrice {
  /** The monthly amounts (list anchor + founding charged). */
  month: CatalogAmounts
  /** The yearly amounts (two months free, derived in the catalog). */
  year: CatalogAmounts
}

/** The resolved catalog items, keyed, from the CODE defaults only (no DB). The single source the page +
 *  the strip read, so the static page never touches the billing tables. PURE. */
export function pricingCatalog(): Record<CatalogItemKey, ResolvedCatalogItem> {
  return catalogConfigByKey(defaultCatalogConfig())
}

// ── The plain price strings every COPY surface interpolates (never hardcode a dollar figure) ─────────

/** The formatted monthly price strings, computed once from the code catalog. Marketing copy (metadata,
 *  FAQ answers, persona pages, funnel beats) interpolates THESE instead of hardcoding "$29"/"$19"/...,
 *  so a catalog change reflows every sentence that quotes a price. PURE data. */
interface PriceStrings {
  /** Business list, and since the beta window closed (ADR-1060) the price a Space is charged, e.g. "$49". */
  businessList: string
  /** 🔴 THE BETA ANCHOR, WHICH IS NO LONGER CHARGED (ADR-1060). Kept because the window is one editable
   *  constant away from re-opening, but NO copy surface may quote it while `isBetaPricingActive()` is
   *  false: a sentence that offers a founding rate the checkout refuses. */
  businessBeta: string
  /** The Collective price a new buyer is charged (ADR-1709 §7: the Founding intro while it is open),
   *  e.g. "$99". Same figure as `collectiveFounding`; kept for callers that quote one number. */
  collective: string
  /** The Collective Founding intro, e.g. "$99" (lib/pricing/beta.ts FOUNDING_OPEN_ITEMS). */
  collectiveFounding: string
  /** The Collective list price the Founding intro sits under, e.g. "$149". */
  collectiveList: string
  /** Non Profit flat, e.g. "$39". */
  nonprofit: string
  /** The Vera AI add-on monthly, e.g. "$20". */
  veraAi: string
  /** The Vera AI add-on yearly, e.g. "$200". */
  veraAiYear: string
  /** The custom domain add-on monthly on Business, e.g. "$19" (LIVE-821). */
  customDomain: string
}

/** Build the interpolable price strings from the ONE code catalog. PURE. Marketing SPECS that a route
 *  renders should take `priceStringsFrom(input.catalog)` instead (SCAN-793), so an /admin/pricing edit
 *  moves them the way it moves /pricing and llms.txt; this zero-argument form is the editor-seed and
 *  test default. */
export function priceStrings(): PriceStrings {
  return priceStringsFrom(pricingCatalog())
}

/** The code-default pricing input: the SAME shape the routes resolve from the operator config
 *  (lib/pricing/pricing-input.ts), built from the code catalog and the code rate vector alone. PURE, so
 *  a spec can be evaluated at module load (the editor seed) and in a test without a database. */
export function defaultPricingInput(): PricingGridInput {
  return { values: PRICING_DEFAULTS, catalog: pricingCatalog() }
}

/** The price strings from a RESOLVED catalog (the operator's config over the code defaults). PURE. */
export function priceStringsFrom(cat: Record<CatalogItemKey, ResolvedCatalogItem>): PriceStrings {
  return {
    businessList: formatLoadoutCents(cat.business_base.month.listCents),
    businessBeta: formatLoadoutCents(cat.business_base.month.foundingCents),
    // Collective carries TWO numbers (ADR-1709 §7, owner 2026-10-19): the $149 list and the $99 Founding
    // intro the checkout bills (lib/pricing/beta.ts FOUNDING_OPEN_ITEMS). `collective` stays the charged
    // (founding) figure for callers that quote one number; a sentence that quotes it uses
    // `collectiveIntroPhrase` so the intro is never read as the list price.
    collective: formatLoadoutCents(cat.collective_base.month.foundingCents),
    collectiveFounding: formatLoadoutCents(cat.collective_base.month.foundingCents),
    collectiveList: formatLoadoutCents(cat.collective_base.month.listCents),
    nonprofit: formatLoadoutCents(cat.nonprofit_seat.month.foundingCents),
    veraAi: formatLoadoutCents(cat.addon_ai.month.foundingCents),
    veraAiYear: formatLoadoutCents(cat.addon_ai.year.foundingCents),
    customDomain: formatLoadoutCents(cat.addon_custom_domain.month.foundingCents),
  }
}

/** THE NARRATIVE SPINE, RE-EXPORTED. The constant itself moved to `./plan-story`, a LEAF module with
 *  no imports of its own (ADR-1368), so a caller that wants one approved sentence no longer has to
 *  take this module's nine-import runtime chain with it. That is not a style preference: it is what
 *  ADR-1363 refused to pay when it declined to derive a page-editor block default from
 *  `PLAN_STORY.paid`, because the fan-out gates that would have priced the import run only in
 *  `postbuild` on Vercel and the cost could not be measured before merging.
 *
 *  This re-export is the compatibility seam, so no existing importer changed. NEW callers outside
 *  `lib/pricing` should import from `@/lib/pricing/plan-story` directly and keep the copy free of the
 *  engine; importing it from HERE re-introduces exactly the chain the split exists to avoid. */
export { PLAN_STORY }

// ── The three commercial tiers (the pricing TABLE columns) ──────────────────────────────────────────

/** The price MODEL for one tier column (ADR-552). `kind` decides how the headline price reads:
 *  - `flat`   : a list anchor struck over a founding price (Business).
 *  - `perSeat`: the same, but per licensed seat (Non Profit). */
type TierPriceKind = 'flat' | 'perSeat' | 'from'

/** One add-on row value in a tier column: a price string for Pro, or a plain "included" / coverage note
 *  for the higher tiers. ADR-472: the AI Engine is the only metered add-on, so a tier carries one cell. */
interface TierAddonCell {
  /** The add-on this cell is for. */
  addon: AddonKey
  /** What the cell reads in this column (e.g. "+$20/mo", "Included"). */
  value: string
}

/** One commercial tier column of the pricing table. Pure data the page renders. */
export interface PricingTier {
  /** A stable id for keys + JSON-LD (`free` / `business` / `collective` / `nonprofit`). Narrower than
   *  SpacePlan on purpose: this is the ADVERTISED ladder, and Independent is not on it (LIVE-227). */
  id: 'free' | 'business' | 'collective' | 'nonprofit' | 'network'
  /** The display name. */
  name: string
  /** The rung identity in a few words (the card's one-liner, e.g. "Own your audience."). */
  tagline: string
  /** How the headline price reads. */
  priceKind: TierPriceKind
  /** The dual-interval price for the headline (Pro base / nonprofit seat / org floor). */
  price: DualPrice
  /** Whether this tier is the highlighted, most-chosen column. Read off the offering model
   *  (pricing-grid `Offering.featured`, the DAWN 2 reference's "Best choice"), never decided here. */
  featured: boolean
  /** One plain line on who the tier is for. */
  forWho: string
  /** The plain billing line (monthly / yearly, per seat, or sales-assist). */
  billing: string
  /** The core-included summary line. */
  coreIncluded: string
  /** The add-on cells in this column (ADR-472: the AI Engine is the only metered add-on). */
  addons: TierAddonCell[]
  /** The take-rate line (the network-only story: 0% on your own, tier rate on network sales), or the
   *  tips-only line on a tier that does not take payments. */
  takeRate: string
  /** Does this tier take payments (ADR-1709)? Read off the offering, which reads the payments gate. */
  sells: boolean
  /** The CTA for this column: a label + href. */
  cta: { label: string; href: string }
  // `preview?: boolean` used to sit here, for a tier with no catalog entry. Every tier has one now, so
  // nothing ever set it and the ladder summary's "(coming soon)" branch was unreachable. Deleted with it.
}

/** The metered add-ons in display order, with their plain marketing labels + the glyph the table prints
 *  beside them. The price comes from the catalog (so a config change is one number). ADR-472: the AI
 *  Engine is now the SOLE metered add-on; Marketing, Team, and Branding folded into Business tier depth. */
export const PRICING_ADDONS: readonly { key: AddonKey; glyph: string; label: string; turnsOn: string }[] = [
  // Listed as "Vera AI" (owner, 2026-07 pricing overhaul): Vera is the one system voice (ADR-231); the
  // Resonance Engine machinery powers it under the hood. The catalog key stays addon_ai.
  // Vera AI left sale (owner ruling 2026-12-12, LIVE-3670): included, fair use, on every paid plan.
  // LIVE-821 (owner ruling 2026-10-06): a flat add-on on Business, included with Collective.
  { key: 'custom_domain', glyph: '🌐', label: 'Custom domain', turnsOn: 'Your Space site on your own domain.' },
]

/** The catalog item key for a metered add-on (ai -> addon_ai). PURE. */
function addonItemKey(addon: AddonKey): CatalogItemKey {
  return `addon_${addon}` as CatalogItemKey
}

/** The add-on price string on a paid tier, e.g. "+$20/mo". PURE. `catalog` defaults to the code catalog;
 *  a caller holding the operator's resolved catalog passes it so the figure moves with an admin edit. */
export function proAddonPrice(
  addon: AddonKey,
  catalog: Record<CatalogItemKey, ResolvedCatalogItem> = pricingCatalog(),
): string {
  const item = catalog[addonItemKey(addon)]
  const amount = formatLoadoutCents(item.month.foundingCents)
  return item.perSeat ? `+${amount}/seat/mo` : `+${amount}/mo`
}

/** The label an offering reads under in a FLAT ladder list (a table column, a bullet list, an
 *  answer-engine line) rather than in a grid with a member/Space heading over it. The only adjustment is
 *  the free Space, whose canon label is the bare word "Free": in a flat list beside the free Member rung
 *  that is ambiguous, so it reads "Free Space". Every other label comes straight from the naming canon.
 *  PURE, and shared by every flat-list caller so they cannot disagree. */
export function offeringLadderLabel(offering: Offering): string {
  return offering.axis === 'plan' && offering.tier === 'free' ? 'Free Space' : offering.label
}

/** The catalog item each SPACE tier is priced from. Free has none ($0 is not a Stripe price). PURE. */
const TIER_ITEM: Record<Exclude<PricingTier['id'], 'free' | 'network'>, CatalogItemKey> = {
  business: 'business_base',
  collective: 'collective_base',
  nonprofit: 'nonprofit_seat',
}

/** The core-included summary per tier. COPY ONLY, and deliberately free of any number: every figure a
 *  column states (its price, its anchor, its take-rate, its add-on cell) is READ from the shared model
 *  below, so a rewrite of this prose can never move a price and a price change can never leave this
 *  prose stale. The lines that used to carry rate literals ("5% on network-sourced sales") are gone. */
const TIER_CORE_INCLUDED: Record<PricingTier['id'], string> = {
  free: 'Every business tool with launch-sized limits: your page, Circles, Events, contacts, email, bookings, Journeys, a free membership tier, donations and tips, and being a Collaborator on other Spaces’ events.',
  business:
    'Selling opens: paid tickets, paid memberships, shop checkout and booking deposits. The limits lift, and you get your own website, team seats, automations, Programs, and hosting Collaborator Spaces.',
  collective:
    'Everything in Business for separate groups that partner: a hub linking partner Spaces, cross-listed Circles and Journeys, a shared calendar and more team seats. Each partner keeps its own members and payouts.',
  // "Everything in Business", not "in Collective": a Network has no partner hub or cross-listing
  // (lib/collective/partners.ts, one tab never both), so the superset claim would be untrue.
  network:
    'Everything in Business for one organization with locations: location leaders, central admins, one membership in every location, one network calendar and home, and a roll-up report.',
  nonprofit:
    'Everything in Business for verified nonprofits, with donations built in and no finder’s fee. Flat, never per seat.',
}

/** The CTA per tier. Copy + route only. */
const TIER_CTA: Record<PricingTier['id'], { label: string; href: string }> = {
  free: { label: 'Start free', href: OPERATOR_START_HREF },
  business: { label: 'Start with Business', href: OPERATOR_START_HREF },
  collective: { label: 'Start a Collective', href: OPERATOR_START_HREF },
  nonprofit: { label: 'Get verified', href: OPERATOR_START_HREF },
  network: networkCheckoutOpen() ? { label: 'Start a Network', href: OPERATOR_START_HREF } : { label: 'Talk to us', href: '/for/networks' },
}

/** Build the public Space tier columns: Free Space FIRST (the first level of Space, where the core
 *  value lives), then every paid plan on the advertised ladder, in ladder order.
 *
 *  DERIVED FROM THE GRID (Phase 5, ADR-916). The column order, the labels, the taglines, the who-it-is-for
 *  lines, and every take-rate now come from lib/pricing/pricing-grid.ts spaceOfferings, the one derived
 *  model /pricing itself renders. This function used to type its own take-rate strings, which is how
 *  /llms.txt and /llms-full.txt ended up publishing a fee ladder an operator edit could not move. Prices
 *  still come through the catalog here (the ladder lines need cents at both intervals, which an Offering
 *  does not carry), from the SAME catalog the offerings are priced from.
 *
 *  INDEPENDENT IS NOT DISPLAYED (owner ruling 2026-09-08, LIVE-227). It is still a real, sellable tier
 *  with its catalog item and its Stripe prices intact; it is sold by hand, because the standalone
 *  white-label site it is sold on is not finished. There is nothing to do here to keep it off: this
 *  function maps spaceOfferings, which maps the advertised ladder, so the columns follow the one list in
 *  lib/pricing/display.ts. The records above are keyed to that same narrower id union, so re-adding the
 *  tier to the ladder without a decision fails to typecheck rather than quietly publishing it.
 *
 *  PURE. `values` defaults to the code take-rates; a caller with the operator's resolved config (the
 *  llms.txt routes) passes them in, so an edit at /admin/pricing moves the published ladder too. */
export function pricingTiers(
  betaActive: boolean = isBetaPricingActive(),
  opts: { values?: PricingDefaults; catalog?: Record<CatalogItemKey, ResolvedCatalogItem> } = {},
): PricingTier[] {
  const cat = opts.catalog ?? pricingCatalog()
  const values = opts.values ?? PRICING_DEFAULTS
  const offerings = spaceOfferings({ values, catalog: cat, betaActive })

  // Each add-on reads Included on a tier whose depth carries its keys (Collective carries Vera AI and the
  // custom domain), and its catalog price everywhere else.
  const tierAddons = (plan: SpacePlan): TierAddonCell[] =>
    PRICING_ADDONS.map((a) => ({
      addon: a.key,
      value: ADDON_ENTITLEMENT_KEYS[a.key].every((k) => planEntitlementKeys(plan).includes(k))
        ? 'Included'
        : proAddonPrice(a.key, cat),
    }))

  // BETA AUTO-REVERT (ADR-811): during beta, a plan with a beta anchor shows it struck under the list;
  // once beta ends the list becomes the price (no strike, no beta caption).
  // effectiveCatalogAmounts mirrors what the checkout charges, so the table never quotes a price the
  // checkout won't honor. An item whose Founding intro is held open (Collective, ADR-1760) keeps its
  // struck list anchor after the cutover, exactly as the checkout keeps billing its founding key.
  const eff = (a: CatalogAmounts, item: CatalogItemKey | null) =>
    effectiveCatalogAmounts(a, foundingOpenFor(item, betaActive))

  // Free has no catalog item ($0 is not a Stripe price); a zeroed DualPrice renders as "Free".
  const zero: CatalogAmounts = { listCents: 0, foundingCents: 0 }

  return offerings.map((o): PricingTier => {
    const id = o.id as PricingTier['id']
    // Network is quoted (SCAN-961): no catalog item, a "from" price read off NETWORK_PLAN, a year at the house rate (two months free).
    const network = id === 'network'
    const itemKey = id === 'free' || id === 'network' ? null : TIER_ITEM[id]
    const item = itemKey ? cat[itemKey] : null
    const from: CatalogAmounts = { listCents: NETWORK_PLAN.monthlyCents, foundingCents: NETWORK_PLAN.monthlyCents }
    // The yearly view strikes the list year while the Founding offer is open: nine months for the first year.
    const foundingYear = networkFoundingOpen() ? networkFoundingYearCents(NETWORK_PLAN.includedChapters) : null
    const fromYear: CatalogAmounts = { listCents: yearlyFromMonthly(NETWORK_PLAN.monthlyCents), foundingCents: foundingYear ?? yearlyFromMonthly(NETWORK_PLAN.monthlyCents) }
    return {
      id,
      name: offeringLadderLabel(o),
      tagline: o.tagline,
      priceKind: network ? 'from' : 'flat',
      price: network ? { month: from, year: fromYear } : item ? { month: eff(item.month, itemKey), year: eff(item.year, itemKey) } : { month: zero, year: zero },
      featured: o.featured,
      forWho: o.forWho,
      billing: o.billing,
      coreIncluded: TIER_CORE_INCLUDED[id],
      addons: item || network ? tierAddons(id as SpacePlan) : [],
      takeRate: o.takeRate,
      sells: o.sells,
      cta: TIER_CTA[id],
    }
  })
}

/** The headline price string for a tier at an interval, e.g. "$19/mo", "$12/seat/mo", "from $199/mo".
 *  PURE. The page renders the list anchor struck through over this separately. */
export function tierHeadline(tier: PricingTier, interval: BillingInterval): string {
  const amounts = interval === 'month' ? tier.price.month : tier.price.year
  // The Free Space column: $0 is not a price, it is the absence of one.
  if (amounts.foundingCents <= 0) return 'Free'
  const amount = formatLoadoutCents(amounts.foundingCents)
  const suffix = interval === 'month' ? '/mo' : '/yr'
  if (tier.priceKind === 'perSeat') return `${amount}/seat${suffix}`
  if (tier.priceKind === 'from') return `from ${amount}${suffix}`
  return `${amount}${suffix}`
}

/** The struck-through LIST anchor string for a tier at an interval, e.g. "$29". PURE. Returns null when
 *  the list equals the founding (no anchor to show). */
export function tierListAnchor(tier: PricingTier, interval: BillingInterval): string | null {
  const amounts = interval === 'month' ? tier.price.month : tier.price.year
  if (amounts.listCents <= amounts.foundingCents) return null
  return formatLoadoutCents(amounts.listCents)
}

// ── The "by who you are" loadout strip (each Mode -> its recommended loadout + monthly total) ─────────

/** One row of the "by who you are" strip: a Mode's plain label, its recommended add-on loadout, the
 *  computed monthly founding total, and the persona page it links to. Pure data. */
interface LoadoutStripRow {
  /** A stable id (the persona slug, e.g. "coaches"). */
  id: string
  /** The plain Mode label, e.g. "Coach". */
  label: string
  /** The persona page path this row links to. */
  href: string
  /** The active add-ons this loadout turns on (atop the Pro base). */
  addons: AddonKey[]
  /** The computed loadout total at the monthly interval (the headline number). */
  total: LoadoutTotal
  /** The plain monthly total label, e.g. "$59/mo" or "$12/seat/mo" for the Nonprofit row. */
  totalLabel: string
  /** When the total is the plan PLUS a metered add-on, the plain breakdown of where it comes from, e.g.
   *  "$19 plan + $20 Vera AI". Null when the total already IS the plan price (a Business-only
   *  door, or the flat Nonprofit plan), so no bare higher number ever reads as the plan price. */
  breakdownLabel: string | null
  /** A plain one-line note on what the loadout is for. */
  note: string
  /** True for the Nonprofit row: per-seat plan, not a Pro loadout. */
  perSeat: boolean
}

/** The recommended-loadout definition per persona, the single source the strip + the persona pages read.
 *  The add-on set drives the live total via computeLoadoutTotal, so the prices are never hardcoded: a
 *  catalog change reflows every figure. Nonprofit is per-seat (no Pro loadout), so it carries an
 *  explicit per-seat headline instead of a computed Pro total. */
interface PersonaLoadout {
  /** The persona slug (the /for/<slug> route + the strip id). */
  slug: string
  /** The plain Mode label. */
  label: string
  /** The add-ons atop the Pro base (empty for the Pro-only event space). */
  addons: AddonKey[]
  /** A plain one-line note. */
  note: string
  /** True for the Nonprofit row: it is a per-seat plan, not a Pro loadout. */
  perSeat?: boolean
}

/** The launch doors (ADR-590; six launch doors with the Network door priced on its own page, ADR-1863): one system, presented by who they are. Each resolves to Business,
 *  Business + Resonance, or the Nonprofit plan. Coaches/healers turn the Resonance
 *  Engine on (Business + Resonance = $49 + $20/mo at list); studios and event hosts run on Business
 *  ($49/mo); nonprofits run the flat Nonprofit plan ($39/mo). The monthly totals come from the catalog,
 *  never hardcoded, so a catalog change reflows every figure — the figures here moved on their own when
 *  the owner closed the beta window (ADR-1060) and the strip flipped to list. */
export const PERSONA_LOADOUTS: readonly PersonaLoadout[] = [
  { slug: 'coaches-and-healers', label: 'Coaches and guides', addons: [], note: 'Packages, scheduling, and a client CRM that suggests who to follow up with.' },
  { slug: 'studios', label: 'Studios and instructors', addons: [], note: 'Classes, memberships, and check-in, whether you run the room or teach in several.' },
  { slug: 'event-hosts', label: 'Event hosts', addons: [], note: 'Tickets, check-in, and a message to everyone who has one.' },
  { slug: 'venues', label: 'Venues', addons: [], note: 'Your calendar, the groups that use your room, and the people who come.' },
  { slug: 'nonprofits', label: 'Nonprofits', addons: [], note: 'Donations, supporters, and programs.', perSeat: true },
]

/** The /for/<slug> path for a persona. Canonical everywhere. PURE. */
export function personaPath(slug: string): string {
  return `/for/${slug}`
}

/** The plain monthly total LABEL for a persona loadout, e.g. "$59/mo", or the per-seat headline for the
 *  Nonprofit row ("$12/seat/mo"). PURE — the strip and the persona page render this so the math never
 *  drifts between them. */
function stripTotalLabel(p: PersonaLoadout, betaActive: boolean = isBetaPricingActive()): string {
  if (p.perSeat) {
    // The Nonprofit door: priced from the flat Non Profit plan ($39/mo, ADR-811), not a Business loadout.
    // The `perSeat` field name is legacy (per-seat billing is retired); it now flags "the flat nonprofit
    // sibling." Renders a FLAT figure, never per seat. No founder discount, so beta-invariant.
    const np = pricingCatalog().nonprofit_seat
    return `${formatLoadoutCents(np.month.foundingCents)}/mo`
  }
  // BETA AUTO-REVERT (ADR-811): during the founder window the strip headlines the beta total; after the
  // cutover it headlines the list total, matching the /pricing table + the checkout so no surface quotes a
  // price another one won't honor.
  const total = computeLoadoutTotal(pricingCatalog(), p.addons, 'month', 1)
  return `${formatLoadoutCents(betaActive ? total.foundingCents : total.listCents)}/mo`
}

/** The plain add-on label for the strip breakdown, e.g. "Vera AI" (from PRICING_ADDONS). Local
 *  to this module so the breakdown never pulls in the personas layer (which imports this one). PURE. */
function stripAddonLabel(addon: AddonKey): string {
  return PRICING_ADDONS.find((a) => a.key === addon)?.label ?? addon
}

/** The plain breakdown of a loadout total, e.g. "$19 plan + $20 Vera AI", so a door whose
 *  recommended loadout adds a metered add-on shows WHERE the total comes from and never reads as a bare
 *  higher plan price. Returns null when there is nothing to break down: the flat Nonprofit plan, or a
 *  Business-only door with no add-on (the total already IS the Business plan price). PURE. */
function stripBreakdownLabel(p: PersonaLoadout, betaActive: boolean = isBetaPricingActive()): string | null {
  if (p.perSeat || p.addons.length === 0) return null
  const cat = pricingCatalog()
  // The Business base carries the founder-window discount; the add-on (Vera AI) does not, so only
  // the base flips to list after the cutover. Mirrors stripTotalLabel so the breakdown always sums to it.
  const base = `${formatLoadoutCents(betaActive ? cat.business_base.month.foundingCents : cat.business_base.month.listCents)} plan`
  const addonParts = p.addons.map((addon) => {
    const item = cat[addonItemKey(addon)]
    return `${formatLoadoutCents(item.month.foundingCents)} ${stripAddonLabel(addon)}`
  })
  return [base, ...addonParts].join(' + ')
}

/** Build one "by who you are" strip row from a persona loadout, computing its live monthly total from
 *  the CODE catalog. PURE. */
function loadoutStripRow(p: PersonaLoadout, betaActive: boolean = isBetaPricingActive()): LoadoutStripRow {
  const total = computeLoadoutTotal(pricingCatalog(), p.addons, 'month', 1)
  return {
    id: p.slug,
    label: p.label,
    href: personaPath(p.slug),
    addons: [...p.addons],
    total,
    totalLabel: stripTotalLabel(p, betaActive),
    breakdownLabel: stripBreakdownLabel(p, betaActive),
    note: p.note,
    perSeat: !!p.perSeat,
  }
}

/** Every "by who you are" strip row, in plan order. PURE. Beta-aware: the strip totals flip from the
 *  founder-window price to list on the cutover, matching the /pricing table + checkout. */
export function loadoutStrip(betaActive: boolean = isBetaPricingActive()): LoadoutStripRow[] {
  return PERSONA_LOADOUTS.map((p) => loadoutStripRow(p, betaActive))
}

// ── What needs a paid plan: READ from the gate map, never typed ──────────────────────────────────────

/** One capability a Space needs a paid plan for, with the plan it opens at. */
interface PaidWall {
  /** The gate key in lib/pricing/gates.ts FEATURE_GATES. */
  gate: string
  /** The capability, in plain product voice ("selling memberships"). */
  what: string
  /** Why it is a wall rather than a meter, one clause, no number in it. */
  why: string
  /** The naming-canon label of the plan the gate opens at ("Business"). */
  plan: string
}

/** The walls, by gate key, with the copy that explains each. The PLAN is deliberately absent: it is
 *  read off the gate at call time, so a floor moved in code or raised by an operator at /admin moves
 *  every sentence that names it. ADR-914 named three walls; the third, revenue splits, lost its gate
 *  in HYG-079 because the feature is not built, and a sentence naming a plan for a capability no
 *  gate carries is exactly the typed claim this list exists to prevent. */
const PAID_WALL_COPY: readonly Omit<PaidWall, 'plan'>[] = [
  {
    // THE SELLING LINE (ADR-1709, LIVE-753): one gate on every money path.
    gate: 'space_payments',
    what: 'taking payments: paid tickets, paid memberships, shop checkout and booking deposits',
    why: 'selling is what Business is for, and free hosting is the point of the free Space',
  },
  {
    gate: 'space_memberships',
    what: 'selling memberships',
    why: 'a membership is a recurring promise to another person',
  },
  {
    gate: 'space_campaigns',
    what: 'campaigns and funnels',
    why: 'that is the line between messaging your own people and running an acquisition machine',
  },
]

/** The capabilities that need a paid plan, each with the plan its gate opens at. PURE. `overrides`
 *  is the operator's live gate map (loadFeatureGateOverrides()), merged over the code map exactly
 *  the way featureAllowed merges it, so a floor an operator raised reads here too; omitted, the code
 *  map alone. A wall whose gate is gone, or disabled, or no longer sits on the plan ladder drops out
 *  rather than naming a plan for nothing. */
export function paidWalls(overrides: FeatureGateOverrides = {}): PaidWall[] {
  const walls: PaidWall[] = []
  for (const copy of PAID_WALL_COPY) {
    const gate = mergeGate(copy.gate, overrides)
    if (!gate || !gate.enabled || gate.axis !== 'plan' || gate.minEntitlement === 'free') continue
    walls.push({ ...copy, plan: SPACE_PLAN_LABEL[gate.minEntitlement as SpacePlan] })
  }
  return walls
}

/** The one-line answer-engine form, e.g. "campaigns and funnels (Business)". PURE. Shared by
 *  /pricing, /llms.txt and /llms-full.txt so the three cannot disagree. A free-floor gate
 *  (LIVE-410 memberships) drops out of paidWalls rather than naming a plan. */
export function paidWallsPhrase(overrides: FeatureGateOverrides = {}): string {
  const parts = paidWalls(overrides).map((w) => `${w.what} (${w.plan})`)
  if (parts.length === 0) return 'nothing'
  if (parts.length === 1) return parts[0]!
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

// ── Mission framing + the answer-engine ladder summary ──────────────────────────────────────────────

/** The one mission-framing line (PRICING-LADDER-PLAN §1a). Plain, no guilt, skeptic-proof: it states
 *  what a paid plan funds, in concrete terms. No em dashes. */
export const MISSION_FRAMING =
  'Frequency is a community collective. We exist to support and create community. A paid plan keeps the collective independent and funds the people and infrastructure behind it, so a Space is funding the work, not just renting software.'

/** The member (personal) pricing note every marketing and AIO surface interpolates. The member ladder is
 *  exactly two rungs (ADR-878): Member is free, and Crew is one clean price, monthly or yearly. No
 *  crossed-out anchor, no third tier. The personal ladder lives on /upgrade; the commercial page notes it
 *  and links there.
 *
 *  BOTH figures are read, never typed (Phase 5, ADR-916): the monthly from the ONE member-price map
 *  (feature-tiers), the yearly from the same two-months-free math the catalog itself uses. The yearly
 *  used to be the literal "$90 a year" in this sentence. */
export const CREW_NOTE = (() => {
  // 🔴 CREW IS PAY-WHAT-YOU-WANT. `foundingLabel` is the FLOOR, not a price, and every surface that
  // interpolates it must read as "from". It said "$9 a month" until now, which was a fixed figure for
  // an offer that has no fixed figure.
  const floor = formatLoadoutCents(PLACEHOLDER_MEMBER_PRICE_CENTS.crew)
  const suggested = formatLoadoutCents(PWYW_CONFIG_DEFAULT.suggestedCents)
  return {
    name: 'Member pricing',
    foundingLabel: floor,
    suggestedLabel: suggested,
    /** The floor already carrying its "from", for the surfaces that interpolate ONE figure into a
     *  sentence ("Crew is {x} a month"). Offered as a field rather than left to each caller because
     *  every caller that had to remember the prefix forgot it, and the result was a marketing page
     *  quoting the cheapest possible Crew as the price of Crew. */
    fromLabel: `from ${floor}`,
    line: `Being a member is free, and stays free: joining, Circles, events, and the people. Crew is the personal tier for backing the community, and you contribute what you want: anything from ${floor} a month, ${suggested} suggested. Every amount buys the same Crew, with a host kit for running more on your own. It lives on the personal upgrade page.`,
    href: '/upgrade',
  } as const
})()

/** THE THREE PUBLIC PLANS (owner 2026-12-02, LIVE-2904), in card order: Crew, Business, Collective. Every
 *  answer-engine surface names these three and nothing else as a plan. Joining free is a line, a free
 *  Space is not a plan, Non Profit is a switch and Network sits below the fold (besidePlansLine). */
const PUBLIC_PLAN_IDS = ['crew', 'business', 'collective'] as const

/** The three public plans out of a full offering list, in card order. PURE. */
export function publicPlanOfferings(offerings: Offering[]): Offering[] {
  return PUBLIC_PLAN_IDS.map((id) => offerings.find((o) => o.id === id)).filter((o): o is Offering => !!o)
}

/** The one line beside the three plans: joining is free, Non Profit is a switch (what it does, never a
 *  fourth price: LIVE-2904 review), Network is for locations.
 *  Every figure is READ from the offerings, so nothing here can go stale. PURE. */
export function besidePlansLine(offerings: Offering[]): string {
  const np = offerings.find((o) => o.id === 'nonprofit')
  const net = offerings.find((o) => o.id === 'network')
  return [
    'Joining is free, and it is not a plan.',
    np
      ? `${np.label} is a switch for verified nonprofits: it shows nonprofit prices on the plans, ${np.findersFee ? `with a finder’s fee of ${np.findersFee}` : 'with no finder’s fee'}.`
      : '',
    net ? `Running more than one location? ${net.label} is for one organization with locations, ${net.monthly}.` : '',
  ].filter(Boolean).join(' ')
}

/** The options every ANSWER-ENGINE surface (llms.txt, llms-full.txt) resolves its ladder from. All
 *  optional: omitted, the summary reads the code defaults, which is what a pure/static caller wants.
 *  A route that can reach the operator's config passes it, so an edit at /admin/pricing moves the
 *  published corpus in the same revalidation as it moves /pricing. */
interface LadderSummaryInput {
  values?: PricingDefaults
  catalog?: Record<CatalogItemKey, ResolvedCatalogItem>
  betaActive?: boolean
}

/** The pricing summary an answer engine can lift: the three public plans (LIVE-2904), the line beside
 *  them, the add-ons and the per-plan take-rates. PURE.
 *
 *  DERIVED FROM THE GRID (Phase 5, ADR-916). Every line is built from lib/pricing/pricing-grid.ts
 *  allOfferings, the same model /pricing renders, so the corpus an answer engine quotes is the page. It
 *  used to be assembled from hand-typed take-rate strings, which is how /llms.txt spent a release
 *  publishing a fee ladder the product had already retired. */
export function pricingLadderSummary(input: LadderSummaryInput = {}): string[] {
  const values = input.values ?? PRICING_DEFAULTS
  const catalog = input.catalog ?? pricingCatalog()
  const all = allOfferings({ values, catalog, betaActive: input.betaActive })
  // Every paid plan has every tool, Vera included (owner rulings 2026-12-12, ADR-2018, LIVE-3682).
  const lines: string[] = [`- ${PLAN_STORY.spineFree}`, `- ${PLAN_STORY.ladderFree}`, `- ${PLAN_STORY.selling}`, `- ${PLAN_STORY.everyToolFree}`]
  for (const o of publicPlanOfferings(all)) {
    const price = o.listAnchor ? `${o.monthly} (list ${o.listAnchor})` : o.monthly
    // A pay-what-you-want rung carries "from" on BOTH figures, because each has to stand alone in a
    // table cell. Read as one sentence they stutter ("from $4.99/mo or from $49.90/yr"), so the second
    // "from" is dropped here — the qualifier is already established by the first.
    const yearly = o.yearly ? ` or ${price.startsWith('from ') ? o.yearly.replace(/^from /, '') : o.yearly}` : ''
    lines.push(
      `- ${offeringLadderLabel(o)}: ${price}${yearly}. ${o.tagline} ${o.forWho} Fee: ${o.takeRate}.`,
    )
  }
  lines.push(`- ${besidePlansLine(all)}`)
  for (const a of PRICING_ADDONS) {
    lines.push(`- ${a.label} add-on: ${proAddonPrice(a.key, catalog)}. ${addonAvailability(a.key)}`)
  }
  lines.push('- Operator seats: included with every plan, never sold separately.')
  return lines
}
