import { describe, it, expect } from 'vitest'
import { PWYW_CONFIG_DEFAULT } from './catalog-config'

// Pricing P1 (ADR-362, docs/PRICING.md) — the PURE entitlement helpers (no IO). These are the
// halves the admin console + the P2 webhook rely on; the IO readers (loadPricingSettings,
// loadFeatureGateOverrides, featureAllowed) are fail-safe wrappers exercised at their call sites.
// The headline invariant under test: OFF preserves current behavior (featureAllowed grants all).

import {
  SPACE_PLANS,
  asSpacePlan,
  planRank,
  planEntitlementKeys,
  planEntitlements,
  planKeysWithAddons,
  SPACE_PLAN_LABEL,
  ADDON_ENTITLEMENT_KEYS,
  ADDON_KEYS,
  ADDONS_ON_SALE,
  BILLING_MANAGED_KEYS,
  spaceHasCustomDomain,
  limitsWaivedPlan,
  NETWORK_PLAN,
  networkCheckoutOpen,
  networkMonthlyCents,
  networkFoundingYearCents,
  networkPackageYearCents,
} from './plans'
import {
  deriveGamificationAccess,
  resolveGamificationAccess,
  asGamificationAccess,
} from './gamification'
import {
  FEATURE_GATES,
  meetsGate,
  mergeGate,
  featureAllowed,
  type FeatureGate,
} from './gates'
import { PRICING_DEFAULTS } from './settings'
import { PLACEHOLDER_METER_LIMITS, allowanceVerdict } from './feature-meters'
import { formatCents, priceRow, memberTierRows, spacePlanRows } from './display'
import { catalogConfigByKey, defaultCatalogConfig } from './catalog-config'

describe('the Network plan (SCAN-956): one owner running many chapters, quote only', () => {
  it('carries the approved numbers', () => {
    expect(SPACE_PLAN_LABEL.network).toBe('Network')
    // $299 plus $59 a chapter, three chapters at the least (owner 2026-10-21).
    expect(NETWORK_PLAN.baseCents).toBe(29_900)
    expect(NETWORK_PLAN.chapterCents).toBe(5_900)
    expect(NETWORK_PLAN.monthlyCents).toBe(47_600)
    expect(NETWORK_PLAN.nonprofitMonthlyCents).toBe(38_000)
    expect(NETWORK_PLAN.includedChapters).toBe(3)
    expect(NETWORK_PLAN.extraChapterCents).toBe(5_900)
    expect(NETWORK_PLAN.nonprofitExtraChapterCents).toBe(4_700)
    expect(NETWORK_PLAN.maxChapters).toBe(25)
    expect(NETWORK_PLAN.networkFeeBps).toBe(200)
    expect(NETWORK_PLAN.centralAdmins).toBe(10)
    expect(PLACEHOLDER_METER_LIMITS.space_crm_resonance_ai!.network).toBe(NETWORK_PLAN.veraMonthlyMatches)
  })

  it('prices chapters: three to start, $59 each, up to 25, then a quote', () => {
    expect(networkMonthlyCents(1)).toBe(47_600) // never below the three included
    expect(networkMonthlyCents(3)).toBe(47_600)
    expect(networkMonthlyCents(4)).toBe(53_500)
    expect(networkMonthlyCents(10)).toBe(88_900)
    expect(networkMonthlyCents(25)).toBe(29_900 + 25 * 5_900)
    expect(networkMonthlyCents(26)).toBeNull()
    expect(networkMonthlyCents(3, { nonprofit: true })).toBe(38_000)
    expect(networkMonthlyCents(10, { nonprofit: true })).toBe(23_900 + 10 * 4_700)
  })

  it('founding and package: nine months for a year, and ten chapters for the price of eight', () => {
    expect(networkFoundingYearCents(3)).toBe(9 * 47_600)
    expect(networkFoundingYearCents(26)).toBeNull()
    expect(networkPackageYearCents()).toBe(771_000)
    expect(networkPackageYearCents({ nonprofit: true })).toBe(615_000)
    // The package bills the base plus seven chapters, less two chapters at the yearly chapter price.
    const yearly = (cents: number) => cents * 10
    const billed = yearly(NETWORK_PLAN.monthlyCents) + 7 * yearly(NETWORK_PLAN.chapterCents) - 2 * yearly(NETWORK_PLAN.chapterCents)
    expect(billed).toBe(networkPackageYearCents() + 0)
  })

  it('opens checkout once a Stripe price id exists, and says Talk to us without one (SCAN-980)', () => {
    expect(NETWORK_PLAN.stripePriceId).toBe('price_1UT3VIPhyalyRPP1avzW5ll0')
    expect(networkCheckoutOpen()).toBe(true)
    expect(networkCheckoutOpen(null)).toBe(false)
    expect(networkCheckoutOpen('price_x')).toBe(true)
    expect(NETWORK_PLAN.quoteLabel).toBe('Talk to us')
  })

  it('includes Vera AI and the custom domain, and a waiver never lowers it', () => {
    expect(planEntitlementKeys('network')).toEqual(expect.arrayContaining(['crm.resonance_ai', 'custom_domain']))
    expect(spaceHasCustomDomain('network', [])).toBe(true)
    expect(limitsWaivedPlan('network')).toBe('network')
  })
})

describe('space tiers (Community Collective ladder · ADR-811)', () => {
  it('SPACE_PLANS carries Collective again, ranked above the Business depth (ADR-1709)', () => {
    expect([...SPACE_PLANS]).toEqual(['free', 'business', 'nonprofit', 'independent', 'collective', 'nonprofit_collective', 'network'])
    expect(planRank('free')).toBe(0)
    for (const p of ['business', 'nonprofit', 'independent']) expect(planRank(p)).toBe(1)
    expect(planRank('collective')).toBe(2)
    expect(planRank('nonprofit_collective')).toBe(2)
    expect(planRank('network')).toBe(3) // Network (SCAN-956) ranks above Collective
    expect(planRank('nonsense')).toBe(0)
  })

  it('narrows unknown / null labels to free, and OLD labels to their new tier (transition shim)', () => {
    // The first-class tiers (+ free) pass through unchanged.
    expect(asSpacePlan('business')).toBe('business')
    expect(asSpacePlan('collective')).toBe('collective')
    expect(asSpacePlan('nonprofit_collective')).toBe('nonprofit_collective')
    expect(asSpacePlan('nonprofit')).toBe('nonprofit')
    expect(asSpacePlan('independent')).toBe('independent')
    expect(asSpacePlan('free')).toBe('free')
    // Retired legacy labels narrow forward: pro/practitioner/partner -> business; organization -> nonprofit;
    // whitelabel -> independent (white-label is now the Independent tier, ADR-811).
    expect(asSpacePlan('pro')).toBe('business')
    expect(asSpacePlan('practitioner')).toBe('business')
    expect(asSpacePlan('partner')).toBe('business')
    expect(asSpacePlan('whitelabel')).toBe('independent')
    expect(asSpacePlan('organization')).toBe('nonprofit')
    // Unknown / null -> free (default-deny).
    expect(asSpacePlan('nonsense')).toBe('free')
    expect(asSpacePlan(null)).toBe('free')
    expect(asSpacePlan(undefined)).toBe('free')
  })

  it('free grants nothing; the free wedge is NEVER an entitlement key', () => {
    expect(planEntitlementKeys('free')).toEqual([])
    expect(planEntitlementKeys('free')).not.toContain('crm.playbooks')
    // crm.autonomy (Phase 3) is a per-Space DIAL, never a tier grant.
    for (const plan of SPACE_PLANS) expect(planEntitlementKeys(plan)).not.toContain('crm.autonomy')
  })

  it('Business depth carries Resonance (LIVE-3670); Non Profit matches; Independent adds branding; Collective adds the domain', () => {
    const businessDepth = [
      'crm',
      'crm.playbooks',
      'email',
      'reporting',
      'space_full_website',
      'space_email_custom_identity',
      'automation',
      'multi_pipeline',
      'team',
      'program',
      // Vera AI left sale (owner ruling 2026-12-12, LIVE-3670): its Resonance keys ride every paid plan.
      'crm.resonance',
      'crm.resonance_ai',
    ]
    expect([...planEntitlementKeys('business')].sort()).toEqual([...businessDepth].sort())
    expect([...planEntitlementKeys('nonprofit')].sort()).toEqual([...businessDepth].sort())
    expect([...planEntitlementKeys('independent')].sort()).toEqual([...businessDepth, 'whitelabel', 'custom_domain'].sort())
    expect(planEntitlements('business').whitelabel).toBeUndefined()
    expect(planEntitlements('business').team).toBe(true)
    expect(planEntitlements('independent').whitelabel).toBe(true)
    const collectiveDepth = [...businessDepth, 'custom_domain'].sort()
    expect([...planEntitlementKeys('collective')].sort()).toEqual(collectiveDepth)
    expect([...planEntitlementKeys('nonprofit_collective')].sort()).toEqual(collectiveDepth)
    expect(planEntitlements('free')['crm.resonance']).toBeUndefined()
    expect(planEntitlements('free')['crm.resonance_ai']).toBeUndefined()
  })

  it('only the custom domain is on sale; the old Vera AI add-on stays known so existing buyers keep it (LIVE-3670, LIVE-821)', () => {
    expect([...ADDON_KEYS]).toEqual(['ai', 'custom_domain'])
    expect([...ADDONS_ON_SALE]).toEqual(['custom_domain'])
    expect(ADDON_ENTITLEMENT_KEYS.custom_domain).toEqual(['custom_domain'])
    expect(ADDON_ENTITLEMENT_KEYS.ai).toEqual(['crm.resonance', 'crm.resonance_ai'])
    // Every paid base carries the Resonance keys; the free plan carries none.
    for (const plan of ['business', 'nonprofit', 'independent', 'collective', 'nonprofit_collective', 'network'] as const) {
      expect(planEntitlementKeys(plan)).toContain('crm.resonance')
      expect(planEntitlementKeys(plan)).toContain('crm.resonance_ai')
    }
    expect(planEntitlementKeys('free')).not.toContain('crm.resonance')
  })

  it('spaceHasCustomDomain: Collective rungs and Independent include it, Business needs the add-on (LIVE-821)', () => {
    expect(spaceHasCustomDomain('collective', [])).toBe(true)
    expect(spaceHasCustomDomain('nonprofit_collective', [])).toBe(true)
    expect(spaceHasCustomDomain('independent', [])).toBe(true)
    expect(spaceHasCustomDomain('business', [])).toBe(false)
    expect(spaceHasCustomDomain('business', ['ai'])).toBe(false)
    expect(spaceHasCustomDomain('business', ['custom_domain'])).toBe(true)
    // Non Profit buys it like Business (owner ruling 2026-10-06 22:37).
    expect(spaceHasCustomDomain('nonprofit', [])).toBe(false)
    expect(spaceHasCustomDomain('nonprofit', ['custom_domain'])).toBe(true)
    expect(spaceHasCustomDomain('free', [])).toBe(false)
    expect(spaceHasCustomDomain('free', ['custom_domain'])).toBe(false) // no add-on on the free plan
    expect(spaceHasCustomDomain(null, [])).toBe(false)
    expect(spaceHasCustomDomain('pro', ['custom_domain'])).toBe(true) // legacy label narrows to business
  })

  it('planKeysWithAddons layers the AI add-on keys onto a tier base (the set-to-target source)', () => {
    // Business + AI: the Business depth PLUS the resonance keys.
    const collAi = planKeysWithAddons('business', ['ai'])
    expect(collAi).toContain('email')
    expect(collAi).toContain('team')
    expect(collAi).toContain('crm.resonance')
    expect(collAi).toContain('crm.resonance_ai')
    // Unknown add-on keys are dropped (default-deny); the result is just the tier base.
    expect(planKeysWithAddons('business', ['nope' as never])).toEqual([...planEntitlementKeys('business')])
  })

  it('BILLING_MANAGED_KEYS is the union of every tier key + the AI add-on key, minus the autonomy dial', () => {
    expect(BILLING_MANAGED_KEYS).toContain('crm')
    expect(BILLING_MANAGED_KEYS).toContain('crm.playbooks')
    // every marketing/team/branding key (now Business depth) is still covered
    expect(BILLING_MANAGED_KEYS).toContain('email')
    expect(BILLING_MANAGED_KEYS).toContain('automation')
    expect(BILLING_MANAGED_KEYS).toContain('multi_pipeline')
    expect(BILLING_MANAGED_KEYS).toContain('reporting')
    expect(BILLING_MANAGED_KEYS).toContain('team')
    expect(BILLING_MANAGED_KEYS).toContain('whitelabel')
    // and the AI resonance keys
    expect(BILLING_MANAGED_KEYS).toContain('crm.resonance')
    expect(BILLING_MANAGED_KEYS).toContain('crm.resonance_ai')
    // the per-Space dial is never billing-managed
    expect(BILLING_MANAGED_KEYS).not.toContain('crm.autonomy')
  })

  it('has a label for every tier (Business, Non Profit)', () => {
    for (const p of SPACE_PLANS) expect(typeof SPACE_PLAN_LABEL[p]).toBe('string')
    expect(SPACE_PLAN_LABEL.business).toBe('Business')
    expect(SPACE_PLAN_LABEL.nonprofit).toBe('Non Profit')
  })
})

describe('gamification access (the third flag)', () => {
  it('derives from billing tier by default: free = earn_only, paid = full', () => {
    expect(deriveGamificationAccess('free')).toBe('earn_only')
    expect(deriveGamificationAccess(null)).toBe('earn_only')
    expect(deriveGamificationAccess('crew')).toBe('full')
  })

  it('asGamificationAccess only accepts the two known values', () => {
    expect(asGamificationAccess('full')).toBe('full')
    expect(asGamificationAccess('earn_only')).toBe('earn_only')
    expect(asGamificationAccess('nonsense')).toBeNull()
    expect(asGamificationAccess(null)).toBeNull()
  })

  it('override wins over the derived default (independent switch)', () => {
    // A free member comped to full
    expect(
      resolveGamificationAccess({ membership_tier: 'free', gamification_access_override: 'full' }),
    ).toBe('full')
    // A paying member held to earn_only
    expect(
      resolveGamificationAccess({ membership_tier: 'crew', gamification_access_override: 'earn_only' }),
    ).toBe('earn_only')
  })

  it('falls through to the derived tier when no override is set', () => {
    expect(resolveGamificationAccess({ membership_tier: 'free' })).toBe('earn_only')
    expect(resolveGamificationAccess({ membershipTier: 'crew' })).toBe('full')
    expect(resolveGamificationAccess(null)).toBe('earn_only')
    expect(resolveGamificationAccess({})).toBe('earn_only')
  })
})

describe('feature gate ladder math (meetsGate)', () => {
  const tierGate: FeatureGate = { axis: 'tier', minEntitlement: 'crew', enabled: true }
  const planGate: FeatureGate = { axis: 'plan', minEntitlement: 'business', enabled: true }

  it('tier ladder: free < crew, and those are the only two rungs (Supporter retired 2026-08-24)', () => {
    expect(meetsGate(tierGate, { tier: 'free' })).toBe(false)
    expect(meetsGate(tierGate, { tier: 'crew' })).toBe(true)
    // The retired label ranks LOWEST now (unknown -> 0, default-deny), so a row that somehow still
    // carried it would be BLOCKED by a crew gate rather than sailing through it.
    expect(meetsGate(tierGate, { tier: 'supporter' as unknown as 'crew' })).toBe(false)
  })

  it('a stored gate MINIMUM of the retired tier is refused, not applied (no fail-open)', () => {
    // The hazard the /admin/pricing tier options dropped for: meetsGate ranks an unknown minimum at
    // 0, so `have >= 0` allows everyone. mergeGate validates against TIER_RANK first, so the retired
    // label loses its rank and the CODE default stands instead of the gate silently opening.
    const merged = mergeGate('vera_unlimited', { vera_unlimited: { minEntitlement: 'supporter' } })
    expect(merged).toEqual(FEATURE_GATES.vera_unlimited)
    expect(merged!.minEntitlement).toBe('crew')
    expect(meetsGate(merged!, { tier: 'free' })).toBe(false)
  })

  it('collapsed plan ladder: free < business ~ nonprofit (paid floor is business · ADR-552)', () => {
    expect(meetsGate(planGate, { plan: 'free' })).toBe(false)
    expect(meetsGate(planGate, { plan: 'business' })).toBe(true)
    expect(meetsGate(planGate, { plan: 'nonprofit' })).toBe(true)
  })

  it('legacy labels narrow through asSpacePlan, so they clear the business floor', () => {
    // meetsGate runs the plan through asSpacePlan, so a Space still carrying a legacy label resolves
    // to its new tier and clears the business gate (the transition shim, no regression).
    expect(meetsGate(planGate, { plan: 'pro' as never })).toBe(true)
    expect(meetsGate(planGate, { plan: 'practitioner' as never })).toBe(true)
    expect(meetsGate(planGate, { plan: 'whitelabel' as never })).toBe(true)
    expect(meetsGate(planGate, { plan: 'organization' as never })).toBe(true)
  })

  it('a disabled gate never blocks', () => {
    expect(meetsGate({ ...tierGate, enabled: false }, { tier: 'free' })).toBe(true)
  })

  it('collaborator HOSTING opens at Business: only a free Space is below it', () => {
    // Collaboration is a LADDER, not a wall. Business hosts a metered few (basic collaboration);
    // Collective hosts unlimited. A locked preview converts badly, a used feature with a ceiling
    // converts well, so the floor moved down to Business and the depth moved to revenue splits.
    const gate = FEATURE_GATES.space_collaborators
    expect(gate).toEqual({ axis: 'plan', minEntitlement: 'business', enabled: true })
    expect(meetsGate(gate, { plan: 'free' })).toBe(false)
    expect(meetsGate(gate, { plan: 'business' })).toBe(true)
    expect(meetsGate(gate, { plan: 'collective' })).toBe(true)
    expect(meetsGate(gate, { plan: 'nonprofit' })).toBe(true)
    expect(meetsGate(gate, { plan: 'independent' })).toBe(true)
  })

  it('unknown / missing entitlement ranks lowest (default-deny)', () => {
    expect(meetsGate(tierGate, {})).toBe(false)
    expect(meetsGate(planGate, { plan: null })).toBe(false)
  })
})

describe('mergeGate (DB override over code default, like mergeChrome)', () => {
  it('returns the code default when there is no override', () => {
    expect(mergeGate('space_memberships', {})).toEqual(FEATURE_GATES.space_memberships)
  })

  it('an override wins for min_entitlement and enabled', () => {
    const merged = mergeGate('space_memberships', { space_memberships: { minEntitlement: 'business', enabled: false } })
    expect(merged?.minEntitlement).toBe('business')
    expect(merged?.enabled).toBe(false)
    // axis still comes from the code default
    expect(merged?.axis).toBe('plan')
  })

  it('builds a gate for a DB-only feature (no code default), inferring the axis from the label', () => {
    const planFeature = mergeGate('custom_thing', { custom_thing: { minEntitlement: 'business' } })
    expect(planFeature?.axis).toBe('plan')
    const tierFeature = mergeGate('custom_perk', { custom_perk: { minEntitlement: 'crew' } })
    expect(tierFeature?.axis).toBe('tier')
  })

  it('returns null for a feature with neither a code default nor a row', () => {
    expect(mergeGate('does_not_exist', {})).toBeNull()
  })
})

describe('featureAllowed — OFF preserves current behavior', () => {
  it('grants EVERYTHING when billing is not live (the OFF invariant)', async () => {
    // Even a free account on a gated feature is allowed while billing is OFF.
    expect(await featureAllowed('space_memberships', { tier: 'free', plan: 'free' }, { gatesLive: false })).toBe(true)
    expect(await featureAllowed('vera_unlimited', { tier: 'free' }, { gatesLive: false })).toBe(true)
  })

  it('an unknown feature is ungated (default-allow for an undeclared key)', async () => {
    expect(await featureAllowed('never_declared', { tier: 'free' }, { gatesLive: true })).toBe(true)
  })

  // 🔴 `vault_cash_in` USED TO BE DEMONSTRATED HERE and is deliberately gone (ADR-1295, owner ruling
  // 2026-09-09, OWN-071), along with the `redeemItem` guard it fed. `vera_unlimited` is the surviving
  // personal gate and carries the same demonstration: it is a COST control (real inference spend per
  // user, no natural ceiling), not a rung of the Quest.
  it('vera_unlimited: OFF is a no-op (free allowed); ON blocks free, allows crew+', async () => {
    expect(await featureAllowed('vera_unlimited', { tier: 'free' }, { gatesLive: false })).toBe(true)
    expect(await featureAllowed('vera_unlimited', { tier: 'free' }, { gatesLive: true })).toBe(false)
    expect(await featureAllowed('vera_unlimited', { tier: 'crew' }, { gatesLive: true })).toBe(true)
  })
})

describe('seeded defaults are sane (mirror the migration)', () => {
  it('the member ladder is Member (free) and Crew alone; annual saves vs 12x monthly (ADR-878)', () => {
    // The founder's canonical ladder. `tier` carries exactly one priced rung, so no surface can read a
    // second member price out of the config, and `supporter` is not even a key here.
    expect(Object.keys(PRICING_DEFAULTS.tier)).toEqual(['crew'])
    expect(PRICING_DEFAULTS.tier).not.toHaveProperty('supporter')
    const crew = PRICING_DEFAULTS.tier.crew
    // 🔴 CREW IS PAY-WHAT-YOU-WANT (owner ruling). This is the FLOOR, not a price: the member picks
    // their own recurring amount at or above it. It was 900 while the offer had no fixed price at all.
    expect(crew.monthly_cents).toBe(PWYW_CONFIG_DEFAULT.minCents)
    expect(crew.annual_cents).not.toBeNull()
    expect(crew.annual_cents!).toBeLessThan(crew.monthly_cents * 12)
  })

  it('Crew ships ONE clean price: no struck $12 anchor in the code default (ADR-878)', () => {
    // The $12 anchor echoed the retired $12 Supporter tier. Crew carries no anchor: it is PWYW.
    expect(PRICING_DEFAULTS.tier.crew.list_cents).toBeUndefined()
    const row = priceRow('crew', 'Crew', PRICING_DEFAULTS.tier.crew)
    expect(row.list).toBeNull()
    expect(row.listCents).toBeNull()
    expect(row.monthly).toBe('$4.99')
    expect(row.annual).toBe('$49.90')
  })

  it('take-rate: the LIVE rungs are the network vector plus BOTH individual seller rates (ADR-914)', () => {
    const t = PRICING_DEFAULTS.take_rate
    // What actually charges (lib/billing/fees.ts): ONE finder's fee (ADR-1978), 10% and never more than
    // $20, on a sale the network sourced, on every plan but Non Profit. The personal rungs are
    // default-deny values only: a personal seller may not take payments.
    expect(t.finder_bps).toBe(1000)
    expect(t.finder_cap_cents).toBe(2000)
    expect(t.network_bps.paid).toBe(1000)
    expect(t.network_bps.collective).toBe(1000)
    expect(t.network_bps.network).toBe(1000)
    expect(t.network_bps.nonprofit).toBe(0)
    // An unresolved plan lands on the free rung, which is the finder's fee, never 0%.
    expect(t.network_bps.free).toBe(t.network_bps.paid)
    // TWO individual seller rungs stay in code (ADR-914) as default-deny values only: personal selling is
    // off (LIVE-753), so these never charge; they only keep an unresolved seller from reading 0%.
    expect(t.member_free_bps).toBe(1000)
    expect(t.member_bps).toBe(800)
    expect(t.member_free_bps).toBeGreaterThan(t.member_bps)
    // A free Space is held to the free-Member standard, so those two rungs are EQUAL: moving a sale into
    // a free Space must not change its rate. Only paying does.
    expect(t.member_free_bps).toBe(t.network_bps.free)
    // The legacy flat trio survives for read-safety on stored blobs only; no charging path reads it.
    expect(t.free_bps).toBe(500)
    expect(t.business_bps).toBe(300)
    expect(t.nonprofit_bps).toBe(300)
  })

  it('vera free cap is the spec value (10/day)', () => {
    // DERIVED, never typed (ADR-917): the operator overlay's default IS the meter's free rung, so the
    // number a member is shown and the number they hit cannot drift apart again.
    expect(PRICING_DEFAULTS.vera_free_daily_cap.messages).toBe(PLACEHOLDER_METER_LIMITS.vera_unlimited!.free)
  })

  it('space plans carry a 14-day free trial (members have none)', () => {
    expect(PRICING_DEFAULTS.trial.days).toBe(14)
  })

  it('plan defaults reflect the Community Collective launch numbers (ADR-811, LIVE-228)', () => {
    // LIVE-228: Business is $49 flat at one advertised tier; no separate Collective plan row.
    const plan = PRICING_DEFAULTS.plan
    expect(plan.business.monthly_cents).toBe(4900) // $49, charged, no beta rate
    expect(plan.business.annual_cents).toBe(49000) // $490, two months free
    expect(plan.business.list_cents).toBeUndefined()
    expect(plan.nonprofit.monthly_cents).toBe(3900) // $39 flat, verified 501c3, no beta rate
    expect(plan.nonprofit.list_cents).toBeUndefined()
    expect(plan.independent.monthly_cents).toBe(24900) // ~$249 white-label (standalone), no beta rate
    expect(plan.independent.list_cents).toBeUndefined()
  })

  it('the settings plan prices MATCH the catalog amounts the checkout charges (no two-price drift)', () => {
    const cat = catalogConfigByKey(defaultCatalogConfig())
    const pairs = [
      [PRICING_DEFAULTS.plan.business, cat.business_base],
      [PRICING_DEFAULTS.plan.nonprofit, cat.nonprofit_seat],
      [PRICING_DEFAULTS.plan.independent, cat.independent_base],
    ] as const
    for (const [setting, item] of pairs) {
      expect(setting.monthly_cents).toBe(item.month.foundingCents)
      expect(setting.list_cents ?? setting.monthly_cents).toBe(item.month.listCents)
    }
  })
})

describe('pricing display (P3 — what the upgrade/plan surfaces render)', () => {
  it('formats cents: whole dollars drop the cents, fractional keep two', () => {
    expect(formatCents(900)).toBe('$9')
    expect(formatCents(39000)).toBe('$390')
    expect(formatCents(950)).toBe('$9.50')
    expect(formatCents(200000)).toBe('$2,000')
  })

  it('priceRow carries labels + the raw cents (monthly/annual)', () => {
    const row = priceRow('business', 'Business', PRICING_DEFAULTS.plan.business)
    expect(row.key).toBe('business')
    expect(row.label).toBe('Business')
    expect(row.monthly).toBe('$49')
    expect(row.annual).toBe('$490')
    expect(row.list).toBeNull() // no strike: there is no beta rate for it to sit under
    expect(row.monthlyCents).toBe(4900)
    expect(row.annualCents).toBe(49000)
  })

  it('memberTierRows is Crew alone, from the operator values, with no strike (ADR-878)', () => {
    const rows = memberTierRows(PRICING_DEFAULTS)
    expect(rows.map((r) => r.key)).toEqual(['crew'])
    // Crew is pay-what-you-want, so the operator value is a FLOOR and every member-facing figure reads
    // "from". A bare "$4.99" would quote the cheapest possible Crew as if it were the price.
    expect(rows[0].monthly).toBe('from $4.99')
    expect(rows[0].annual).toBe('from $49.90')
    expect(rows[0].list).toBeNull() // one clean price, never a crossed-out $12
  })

  it('no member row anywhere renders a $12 price (ADR-878)', () => {
    // The whole member ladder, priced. Nothing on it may read $12: that was the retired Supporter
    // rate AND the retired Crew anchor, and both are gone.
    const labels = memberTierRows(PRICING_DEFAULTS).flatMap((r) => [r.monthly, r.annual, r.list])
    expect(labels).not.toContain('$12')
    expect(memberTierRows(PRICING_DEFAULTS).some((r) => r.monthlyCents === 1200)).toBe(false)
    expect(memberTierRows(PRICING_DEFAULTS).some((r) => r.listCents === 1200)).toBe(false)
  })

  it('an operator-set anchor is still honored (the config decides, not the code)', () => {
    // Removing the DEFAULT anchor does not remove the capability: an operator who deliberately sets
    // tier.crew.list_cents at /admin/pricing still gets a strike, exactly as the plan rows do.
    const row = priceRow('crew', 'Crew', { monthly_cents: 900, annual_cents: 9000, list_cents: 1500 })
    expect(row.list).toBe('$15')
  })

  it('spacePlanRows lists the WHOLE ADVERTISED ladder, in order (ADR-811, LIVE-227)', () => {
    // betaActive is explicit now (ADR-880): the ladder resolves the way the checkout charges.
    const rows = spacePlanRows(PRICING_DEFAULTS, true)
    // 🔴 THE ADVERTISED LADDER, NOT EVERY PAID PLAN. Independent is still a real, sellable, paid tier
    // with its catalog item and Stripe prices intact; the owner ruled on 2026-09-08 that it is sold by
    // hand rather than published, because the standalone white-label site it is sold on is not
    // finished. It has no display row for exactly that reason, and lib/pricing/display.ts
    // ADVERTISED_SPACE_PLANS is the one list this and every other public surface derives from.
    // Collective is advertised again from LIVE-759 (ADR-1709); Non Profit Collective is sold but read
    // as a line under Non Profit, not a row of its own.
    expect(rows.map((r) => r.key)).toEqual(['business', 'collective', 'nonprofit'])
    expect(rows.map((r) => r.label)).toEqual(['Business', 'Collective', 'Non Profit'])
    expect(rows.some((r) => r.key === 'independent')).toBe(false)
    expect(rows.some((r) => r.key === 'nonprofit_collective')).toBe(false)
    // With the window open the Founding Collective rate shows ($99 a month, owner 2026-10-06).
    expect(rows.find((r) => r.key === 'collective')?.annual).toBe('$990')
    // every advertised plan carries an annual line (two months free)
    expect(rows.find((r) => r.key === 'business')?.annual).toBe('$490')
    expect(rows.find((r) => r.key === 'nonprofit')?.annual).toBe('$390')
    // Business is flat $49: no list anchor
    expect(rows.find((r) => r.key === 'business')?.list).toBeNull()
    expect(rows.find((r) => r.key === 'nonprofit')?.list).toBeNull()
    // NON-VACUITY: the tier the row set omits is still fully priced in the config it derives from, so
    // this is a display decision and not a quietly deleted plan.
    expect(PRICING_DEFAULTS.plan.independent.monthly_cents).toBe(24900)
  })
})

describe('LIVE-822: a staff-waived Space clears every plan gate at Collective', () => {
  it('limitsWaivedPlan lifts a lower plan to Collective and keeps a Collective-rank plan', () => {
    expect(limitsWaivedPlan('free')).toBe('collective')
    expect(limitsWaivedPlan('business')).toBe('collective')
    expect(limitsWaivedPlan(null)).toBe('collective')
    expect(limitsWaivedPlan('nonprofit_collective')).toBe('nonprofit_collective')
  })

  it('meetsGate opens every enabled plan gate for a waived free Space, and only for a waived one', () => {
    const planGates = Object.values(FEATURE_GATES).filter((g) => g.axis === 'plan')
    expect(planGates.length).toBeGreaterThan(0)
    for (const gate of planGates) {
      expect(meetsGate(gate, { plan: 'free', limitsWaived: true })).toBe(true)
    }
    expect(planGates.some((g) => !meetsGate(g, { plan: 'free' }))).toBe(true)
    expect(planGates.some((g) => !meetsGate(g, { plan: 'free', limitsWaived: false }))).toBe(true)
  })

  it('allowanceVerdict resolves a waived Space to unlimited and leaves an unwaived one capped', () => {
    const waived = allowanceVerdict('space_qr', 'collective', 5, { gatesLive: true, floor: 5, limitsWaived: true })
    expect(waived).toMatchObject({ allowed: true, allowance: null, enforced: false })
    const capped = allowanceVerdict('space_qr', 'collective', 5, { gatesLive: true, floor: 5 })
    expect(capped).toMatchObject({ allowed: false, allowance: 5, enforced: true })
  })
})
