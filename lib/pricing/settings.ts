// PRICING SETTINGS + FLAGS — the operator-editable VALUES (prices, take-rates, caps, trial,
// annual discount) and the on/off switches that govern billing. Server-only (service-role reads),
// FAIL-SAFE: every read falls back to the seeded code defaults so a transient DB hiccup, or the
// pre-migration state, never breaks a price display or wrongly turns billing on.
//
// EVERYTHING SHIPS OFF (ADR-362, docs/PRICING.md). The CHARGING gate is `billingLive()` =
// billingEnabled() (the Stripe env keys, lib/billing/stripe.ts) AND the `billing_live` platform
// flag — so even a fully configured Stripe env stays OFF until an operator flips the master switch.
//
// TWO SWITCHES, NOT ONE (ADR-874). `billingLive()` answers "may we CHARGE". `featureGatesLive()`
// answers "do the paid feature GATES bite yet" = billingLive() AND the `beta_grace` window has ended.
// Charging paths take the first; every feature-gating path takes the second. Do not re-conflate them.
//
// THIS MODULE IS THE OPERATOR OVERLAY, NOT A PRICE LIST (Phase 5, ADR-916). The code-default values live
// in lib/pricing/defaults.ts, where every one of them is DERIVED: Space prices from the code catalog the
// checkout bills (lib/billing/pricing-keys.ts CATALOG), the take-rates from NETWORK_TAKE_RATE_DEFAULT (the
// same vector lib/billing/fees.ts falls back to), the Crew price from the one pure member-price map
// (lib/pricing/feature-tiers.ts). This file reads the `pricing_settings` table and layers it over them,
// the same contract gates.ts / page-chrome.ts use.

import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { billingEnabled } from '@/lib/billing/enabled'
import { crewFloorPrice, planPriceFromAmounts, PRICING_DEFAULTS, type PricingDefaults } from './defaults'
import { networkTakeRateFromStored, type StoredTakeRateFields } from '@/lib/billing/pricing-keys'
import { asPwywConfig, catalogConfigKey, PWYW_CONFIG_KEY, resolveCatalogItem } from './catalog-config'
import {
  asHouseholdBundleConfig,
  HOUSEHOLD_BUNDLE_DEFAULT,
  type HouseholdBundleConfig,
} from './bundle'
import { asBetaGrace, betaGraceActive, BETA_GRACE_DEFAULT, type BetaGraceConfig } from './beta'
import { asFoundingConfig, FOUNDING_DEFAULT, type FoundingConfig } from './founding'
import { asDomainMarkupCents, DOMAIN_MARKUP_DEFAULT_CENTS, DOMAIN_MARKUP_SETTING_KEY } from '@/lib/sites/domain-pricing'

// ── The seeded DEFAULT values ─────────────────────────────────────────────────────────────
// They live in lib/pricing/defaults.ts, a PURE module, so the derived pricing model (pricing-grid,
// pricing-page) can read the same shape without dragging the service-role client into a client bundle.
// Re-exported here because this has always been the import site every price display reaches for.

export { PRICING_DEFAULTS } from './defaults'
export type { PricingDefaults, TierPrice } from './defaults'

// The key -> default-value map for the pricing_settings rows (matches the migration seed). The
// Phase C catalog-config keys (catalog.<item>, catalog.seat, catalog.pwyw, catalog.addon_enabled,
// ADR-463) are NOT seeded here: catalog-config.ts owns their code-default fallback per item, so an
// absent row reads the Phase B CATALOG amount. Seeding them would duplicate that source of truth.
const SETTING_DEFAULTS: Record<string, unknown> = {
  // No 'tier.crew' default either, and for a sharper reason (ADR-919): Crew is pay-what-you-want, so
  // its only number is the PWYW floor and getPricingValues DERIVES the row from catalog.pwyw.minCents.
  // Nothing picks this key any more. Seeding it would put a second Crew price back in the map for a
  // future reader to find and trust, which is precisely the drift that shipped a $9 charge for a
  // $4.99 offer. A stored row is still read into the raw map and simply never consumed.
  //
  // No 'tier.supporter' default (ADR-878): Supporter is off the sellable ladder, so there is no member
  // price for it to seed. Same treatment, same reason.
  'plan.business': PRICING_DEFAULTS.plan.business,
  'plan.independent': PRICING_DEFAULTS.plan.independent,
  'plan.nonprofit': PRICING_DEFAULTS.plan.nonprofit,
  'plan.collective': PRICING_DEFAULTS.plan.collective,
  'plan.nonprofit_collective': PRICING_DEFAULTS.plan.nonprofit_collective,
  take_rate: PRICING_DEFAULTS.take_rate,
  vera_free_daily_cap: PRICING_DEFAULTS.vera_free_daily_cap,
  trial: PRICING_DEFAULTS.trial,
  annual_discount: PRICING_DEFAULTS.annual_discount,
}

/** The raw settings read: the defaults-merged map PLUS whether the DB read actually SUCCEEDED.
 *  REQUEST-CACHED. Internal — loadPricingSettings below is the public, values-only view that every
 *  price display uses. The `ok` bit exists for the one reader whose FAIL-SAFE DIRECTION depends on
 *  telling "the operator stored nothing" apart from "we could not read what the operator stored":
 *  featureGatesLive() (ADR-874) must never enforce the paid gates on the strength of a failed read.
 *  The pricing_settings table isn't in the generated types yet (ADR-246) — reached untyped. */
const readPricingSettings = cache(async (): Promise<{ values: Record<string, unknown>; ok: boolean }> => {
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS }
  try {
    const db = createAdminClient()
    const { data, error } = await (db as unknown as {
      from: (t: string) => {
        select: (c: string) => Promise<{ data: Record<string, unknown>[] | null; error: unknown }>
      }
    })
      .from('pricing_settings')
      .select('key, value')
    if (error || !data) return { values: out, ok: false }
    for (const r of data) {
      const key = typeof r.key === 'string' ? r.key : null
      if (key && r.value != null) out[key] = r.value
    }
    return { values: out, ok: true }
  } catch {
    return { values: out, ok: false }
  }
})

/** Read ALL pricing settings as a key -> jsonb map, merged over the seeded defaults. REQUEST-CACHED;
 *  FAIL-SAFE: any error (or missing table) yields the full defaults, so prices always render. */
export const loadPricingSettings = cache(async (): Promise<Record<string, unknown>> => {
  return (await readPricingSettings()).values
})

/** The stored `take_rate` blob, whatever its vintage, as the typed rung-keyed shape (LIVE-230). The flat
 *  legacy trio merges per field as before. The `network_bps` vector is REBUILT per rung through the one
 *  function that knows both stored shapes (`networkTakeRateFromStored`): a row written before LIVE-230
 *  carries `free / business / collective / nonprofit / independent`, and its retired plan-named keys are
 *  dropped here rather than carried into the typed value, so no reader downstream ever sees a vector
 *  it has to guess at. A rung the row lacks is the seeded rung, never undefined and never 0. PURE. */
function normaliseTakeRate(stored: unknown): PricingDefaults['take_rate'] {
  const row = (stored && typeof stored === 'object' ? stored : {}) as Partial<PricingDefaults['take_rate']> &
    StoredTakeRateFields
  const vec = networkTakeRateFromStored(row)
  return {
    ...PRICING_DEFAULTS.take_rate,
    ...row,
    member_free_bps: vec.memberFree,
    member_bps: vec.member,
    network_bps: { free: vec.free, paid: vec.paid, collective: vec.collective, network: vec.network, nonprofit: vec.nonprofit },
    // The one finder's fee and its cap (ADR-1978). Every rung above but Non Profit mirrors `finder_bps`.
    finder_bps: vec.paid,
    finder_cap_cents: vec.capCents,
  }
}

/** The full, typed pricing values (DB merged over defaults). FAIL-SAFE to PRICING_DEFAULTS. */
export async function getPricingValues(): Promise<PricingDefaults> {
  const raw = await loadPricingSettings()
  const pick = <T>(key: string, fallback: T): T => (raw[key] != null ? (raw[key] as T) : fallback)
  return {
    tier: {
      // 🔴 CREW IS PAY-WHAT-YOU-WANT, so its "price" is the PWYW FLOOR and there is exactly ONE operator
      // control for it: `catalog.pwyw.minCents`, the same number the picker offers and the checkout
      // re-validates against. This used to `pick('tier.crew', ...)` a second, independently-editable
      // price row, which meant an operator could set the floor to $4.99 and leave a stale $9 in
      // `tier.crew` — and they had: production stored {900, 9000} against a live floor of 499. Every
      // display would then quote a price no member could be charged. Deriving here is what makes those
      // two numbers incapable of disagreeing; the stale row is ignored rather than migrated, so a
      // database that still holds it is already correct.
      crew: crewFloorPrice(asPwywConfig(raw[PWYW_CONFIG_KEY]).minCents),
    },
    plan: {
      business: pick('plan.business', PRICING_DEFAULTS.plan.business),
      nonprofit: pick('plan.nonprofit', PRICING_DEFAULTS.plan.nonprofit),
      independent: pick('plan.independent', PRICING_DEFAULTS.plan.independent),
      // 🔴 COLLECTIVE IS DERIVED FROM THE CATALOG, like Crew above, not picked from `plan.collective`.
      // Production stored {14900, 149000} with no list anchor in that row, written before the Founding
      // intro (ADR-1709 §7, owner 2026-10-19: $149 list, $99 Founding). Picking it would quote $149 on
      // /pricing while the checkout bills the $99 founding key, the exact display-vs-charge split the
      // beta machinery exists to prevent. The operator's control is the catalog row
      // (`catalog.collective_base`, edited at /admin/pricing), the same row the checkout resolves, so
      // the two numbers cannot disagree; the stale `plan.collective` row is ignored, not migrated.
      collective: planPriceFromAmounts(
        resolveCatalogItem('collective_base', raw[catalogConfigKey('collective_base')]).month,
        resolveCatalogItem('collective_base', raw[catalogConfigKey('collective_base')]).year,
      ),
      nonprofit_collective: pick('plan.nonprofit_collective', PRICING_DEFAULTS.plan.nonprofit_collective),
    },
    // Merge each bps field over the default so a legacy DB row (written before `free_bps` existed) still
    // resolves a free rate instead of an undefined → NaN fee. The default is the code source of truth.
    take_rate: normaliseTakeRate(pick('take_rate', {})),
    vera_free_daily_cap: pick('vera_free_daily_cap', PRICING_DEFAULTS.vera_free_daily_cap),
    trial: pick('trial', PRICING_DEFAULTS.trial),
    annual_discount: pick('annual_discount', PRICING_DEFAULTS.annual_discount),
  }
}

// ── Flags (platform_flags) — the master switch + per-tier/plan + per-role gamification ────

/** Every pricing flag key (matches the migration seed). Their DEFAULTS when a row is absent. */
export const PRICING_FLAG_KEYS = [
  'billing_live',
  'tier_crew_enabled',
  // INERT (ADR-878). Supporter left the sellable ladder, so memberTierSellable('supporter') refuses
  // regardless of this flag. The key stays in the list only so the operator console keeps reading and
  // showing the stored row honestly (and so the flag read never 404s); nothing consults it to sell.
  'tier_supporter_enabled',
  'plan_business_enabled',
  'plan_nonprofit_enabled',
  // Collective and Non Profit Collective (ADR-1709) share `plan_collective_enabled`, the Founding
  // Collective switch: it goes on only after member Spaces and the network home work (OWN-096).
  // Independent sells via independent_base. Default OFF; ON + billing_live to sell.
  'plan_collective_enabled',
  'plan_independent_enabled',
  'gamification_full_member',
  'gamification_full_crew',
  // NO 'gamification_full_supporter' (owner directive, 2026-08-24; HYG-078 / ADR-1442). The
  // Supporter RUNG left EntitlementTier, so no tier can select that flag: GAMIFICATION_FLAG is
  // keyed by the union and has two entries. A key kept here would render an operator toggle that
  // gates nothing, which is the "a dead switch reads as coverage" failure. The seed no longer
  // inserts it; a greenfield delete sits in 20260723010000. Production: execute_sql the same
  // delete (no new ledger row). loadPricingFlags already filters on this list.
  // Household / Circle multi-seat bundle (ADR-370, REMAINING-WORK #6). Default OFF (never sold while OFF).
  'bundle_household_enabled',
  // `catalog_operator_seat_active` (ADR-803) was retired with the $12 operator seat (ADR-1810): seats
  // are included per tier, never sold. A leftover platform_flags row is filtered out by this list.
  // Buying a domain inside Frequency (LIVE-781). Default OFF: the Domain section shows Buy a new domain
  // as Coming soon until an operator turns this on, which waits on Vercel confirming that buying
  // domains for customers is allowed. Sells only with billing_live too (domainPurchaseEnabled).
  'domain_purchase_enabled',
  // A purchased plan mix (Path B pricing answers 1 and 4): a Space plan priced on the planner, with its
  // quantities written to the space_plan_allocations ledger when the subscription settles. Default OFF:
  // the planner stays an estimate and no mix checkout opens until an operator turns this on. Sells only
  // with billing_live too (planMixSellable, lib/billing/space-plan-mix-checkout.ts).
  'plan_mix_enabled',
] as const

export type PricingFlagKey = (typeof PRICING_FLAG_KEYS)[number]

// Default OFF/safe for everything except the one flag that already matches today's behavior (crew
// gets full gamification, mirroring the derive-from-tier default).
const FLAG_DEFAULTS: Record<PricingFlagKey, boolean> = {
  billing_live: false,
  tier_crew_enabled: false,
  tier_supporter_enabled: false,
  plan_business_enabled: false,
  plan_nonprofit_enabled: false,
  plan_collective_enabled: false,
  plan_independent_enabled: false,
  gamification_full_member: false,
  gamification_full_crew: true,
  bundle_household_enabled: false,
  domain_purchase_enabled: false,
  plan_mix_enabled: false,
}

/** Read all pricing flags as a key -> boolean map, merged over the safe defaults. REQUEST-CACHED;
 *  FAIL-SAFE to the defaults (so billing_live reads FALSE on any error — fail closed for spend). */
export const loadPricingFlags = cache(async (): Promise<Record<PricingFlagKey, boolean>> => {
  const out: Record<PricingFlagKey, boolean> = { ...FLAG_DEFAULTS }
  try {
    const db = createAdminClient()
    const { data } = await db
      .from('platform_flags')
      .select('key, value')
      .in('key', PRICING_FLAG_KEYS as unknown as string[])
    for (const r of data ?? []) {
      if (PRICING_FLAG_KEYS.includes(r.key as PricingFlagKey)) {
        out[r.key as PricingFlagKey] = Boolean(r.value)
      }
    }
    return out
  } catch {
    return out
  }
})

/** The master `billing_live` flag alone. FAIL-SAFE FALSE (fail closed for spend safety). */
export async function billingLiveFlag(): Promise<boolean> {
  const flags = await loadPricingFlags()
  return flags.billing_live
}

/** Is billing ACTUALLY live? The single CHARGING gate: the Stripe env keys (billingEnabled) AND the
 *  operator master switch (billing_live). OFF by default even with env keys present, so nothing charges
 *  in P1. This answers ONE question — MAY WE CHARGE / is checkout sellable — and every charging path
 *  (checkout creation, *Sellable, webhook reconciliation, dunning) checks it. FAIL-SAFE FALSE.
 *
 *  It deliberately does NOT answer "are the feature gates enforced". That is featureGatesLive() below
 *  (ADR-874); passing this into featureAllowed is the conflation that ADR fixed. */
export async function billingLive(): Promise<boolean> {
  try {
    return billingEnabled() && (await billingLiveFlag())
  } catch {
    return false
  }
}

// ── The FEATURE-GATE switch (ADR-874) — separate from the charging switch ─────────────────────────
// Selling and gating are two decisions on two dates. `billingLive()` says we may CHARGE; this says the
// paid-feature ladder actually BITES. Turning billing on to open checkout must not, in the same instant,
// revoke paid features from every free Space — members explore the levels through the beta grace window
// and start paying when it ends.

/** The `beta_grace` window config (ADR-874), merged over the code default. Kept out of the typed
 *  PricingDefaults core and read through here, exactly like getFoundingConfig / getHouseholdBundle: the
 *  settings layer already falls back to code defaults for an ABSENT key, so no migration seeds this row.
 *  FAIL-SAFE to BETA_GRACE_DEFAULT (grace ON), never to no-grace. */
export async function getBetaGrace(): Promise<BetaGraceConfig> {
  try {
    return asBetaGrace((await readPricingSettings()).values.beta_grace)
  } catch {
    return BETA_GRACE_DEFAULT
  }
}

/** Are the paid FEATURE GATES enforced right now? TRUE only when billing is live AND the beta grace
 *  window has ENDED. This is what featureAllowed / every plan-ladder wall consults — never billingLive().
 *
 *  - billing OFF                  -> false (nothing is gated; the pre-launch behavior, unchanged).
 *  - billing ON, in grace         -> false (checkout sells, every Space keeps exploring the levels).
 *  - billing ON, grace ended/none -> true  (the ladder bites).
 *
 *  FAIL-SAFE FALSE, and note the direction: false here means GRANT. A transient read error must never
 *  enforce the gates early and strip a member's or a Space's features, so any failure degrades to grace
 *  still on, matching this repo's never-lock-out posture everywhere else in pricing. (billingLive() is
 *  the opposite direction on purpose: it fails closed, because its failure mode is charging someone.) */
export async function featureGatesLive(): Promise<boolean> {
  try {
    if (!(await billingLive())) return false
    const { values, ok } = await readPricingSettings()
    // A FAILED read is not "the operator configured no grace window". Falling through to the code
    // default here would enforce the gates the moment that default date passed, on the strength of a
    // DB hiccup — the exact early lockout this fail-safe exists to prevent. Degrade to grace ON.
    if (!ok) return false
    return !betaGraceActive(asBetaGrace(values.beta_grace))
  } catch {
    return false
  }
}

/** The per-tier enable flag for a SELLABLE paid member tier (must be ON, with billing live, to SELL it).
 *  Crew is the only entry: the sellable member ladder is Member (free) and Crew (ADR-878). */
const TIER_FLAG: Record<'crew', 'tier_crew_enabled'> = {
  crew: 'tier_crew_enabled',
}

/** Is this member tier sellable right now? billingLive() AND the per-tier switch (P3). GATED — false
 *  while billing is OFF, so the upgrade surface shows a tasteful disabled "coming soon" CTA instead of
 *  a live checkout. The mirror of spacePlanSellable for personal tiers. FAIL-SAFE FALSE.
 *
 *  SUPPORTER IS ALWAYS FALSE, regardless of `tier_supporter_enabled` (ADR-878, on top of ADR-458 which
 *  retired Supporter as a tier). The parameter still ACCEPTS 'supporter' so a stale caller cannot be a
 *  type error that quietly becomes a live checkout; it refuses in code, belt and braces with the flag
 *  default being false and the SQL that turns the prod flag off. Nothing sells Supporter again without
 *  deleting this branch on purpose. */
export async function memberTierSellable(tier: 'crew' | 'supporter'): Promise<boolean> {
  if (tier === 'supporter') return false
  try {
    if (!(await billingLive())) return false
    const flags = await loadPricingFlags()
    return flags[TIER_FLAG[tier]] === true
  } catch {
    return false
  }
}

/** The Household / Circle bundle config (ADR-370, REMAINING-WORK #6), merged over the seeded default.
 *  FAIL-SAFE to HOUSEHOLD_BUNDLE_DEFAULT. The bundle config is not in PricingDefaults (it keeps the typed
 *  core stable); read it through here. */
export async function getHouseholdBundle(): Promise<HouseholdBundleConfig> {
  try {
    const raw = await loadPricingSettings()
    return asHouseholdBundleConfig(raw.household_bundle)
  } catch {
    return HOUSEHOLD_BUNDLE_DEFAULT
  }
}

/** Is the Household / Circle bundle sellable right now? billingLive() AND bundle_household_enabled.
 *  GATED — FALSE while billing is OFF, so the bundle is never sold and no member is seated. The mirror
 *  of memberTierSellable / spacePlanSellable for the bundle. FAIL-SAFE FALSE. */
export async function bundleSellable(): Promise<boolean> {
  try {
    if (!(await billingLive())) return false
    const flags = await loadPricingFlags()
    return flags.bundle_household_enabled === true
  } catch {
    return false
  }
}

/** The Founders Round + Founding Businesses rate config (ADR-599), merged over the seeded default.
 *  FAIL-SAFE to FOUNDING_DEFAULT. Like getHouseholdBundle, this is kept out of the typed PricingDefaults
 *  core and read through here (a founding rate is a locked display value, never a live charge — nothing
 *  here charges; the money flip is gated by billingLive()). Read via the 'founding' pricing_settings key. */
export async function getFoundingConfig(): Promise<FoundingConfig> {
  try {
    const raw = await loadPricingSettings()
    return asFoundingConfig(raw.founding)
  } catch {
    return FOUNDING_DEFAULT
  }
}

/** The yearly markup Frequency adds to Vercel's at-cost domain price, in whole cents (LIVE-781; owner
 *  ruling 2026-10-06: a small markup, operator-set). Read from the `domain_markup` pricing_settings key
 *  ({ cents }), edited in /admin/pricing. FAIL-SAFE to DOMAIN_MARKUP_DEFAULT_CENTS ($3), never to 0
 *  and never to an unbounded figure (asDomainMarkupCents clamps it). */
export async function getDomainMarkupCents(): Promise<number> {
  try {
    const { values, ok } = await readPricingSettings()
    if (!ok) return DOMAIN_MARKUP_DEFAULT_CENTS
    return asDomainMarkupCents(values[DOMAIN_MARKUP_SETTING_KEY])
  } catch {
    return DOMAIN_MARKUP_DEFAULT_CENTS
  }
}

/** May a Space buy a domain right now? billingLive() AND the `domain_purchase_enabled` switch. FAIL-SAFE
 *  FALSE: the buy method shows Coming soon on any doubt. The registrar config is checked by the caller. */
export async function domainPurchaseEnabled(): Promise<boolean> {
  try {
    if (!(await billingLive())) return false
    const flags = await loadPricingFlags()
    return flags.domain_purchase_enabled === true
  } catch {
    return false
  }
}

/** May a Space buy a plan mix right now? billingLive() AND the `plan_mix_enabled` switch. FAIL-SAFE
 *  FALSE: on any doubt the planner stays an estimate and no mix checkout opens. */
export async function planMixSellable(): Promise<boolean> {
  try {
    if (!(await billingLive())) return false
    const flags = await loadPricingFlags()
    return flags.plan_mix_enabled === true
  } catch {
    return false
  }
}

// ── Writes (service-role; call ONLY from admin-gated server actions) ──────────────────────
// authz-delegated: setPricingSetting is a caller-trusted operator-config write (ADR-274) with no
// per-caller scope by design (pricing values are platform-wide config); authorization lives at its
// only call sites, the janitor-gated /admin/pricing actions (each calls requireAdmin('janitor')).

/** Upsert a pricing_settings VALUE (jsonb). Service-role; the admin pricing actions gate the
 *  caller. Throws on a DB error so the action can surface it. */
export async function setPricingSetting(key: string, value: unknown, changedBy?: string | null): Promise<void> {
  const db = createAdminClient()
  const { error } = await (db as unknown as {
    from: (t: string) => {
      upsert: (v: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>
    }
  })
    .from('pricing_settings')
    .upsert({ key, value, updated_at: new Date().toISOString(), updated_by: changedBy ?? null })
  if (error) throw new Error(error.message ?? 'Could not save pricing setting.')
}
