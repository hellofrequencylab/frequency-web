import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** Does this href resolve to a real App Router page?
 *
 *  Walks app/ for a matching page.tsx, allowing for route groups -- `(marketing)` and friends
 *  are directories that contribute NOTHING to the URL, so `/pricing` may live at
 *  `app/(marketing)/pricing/page.tsx`. Dynamic segments (`[slug]`) match any one segment.
 *  Anchors and query strings are stripped before matching. */
function routeExists(href: string): boolean {
  const path = href.split('#')[0].split('?')[0].replace(/\/$/, '')
  const segments = path.split('/').filter(Boolean)
  const roots = ['app']
  const walk = (dir: string, rest: string[]): boolean => {
    if (rest.length === 0 && (existsSync(join(dir, 'page.tsx')) || existsSync(join(dir, 'route.ts')))) {
      return true
      // No early false: a route group contributes nothing to the URL, so with rest
      // exhausted the page may still sit one group deeper — the loop below finds
      // e.g. /join at app/join/(induction)/page.tsx.
    }
    const [head, ...tail] = rest
    // Exact segment, then any dynamic segment, then transparently through route groups.
    if (rest.length > 0 && existsSync(join(dir, head)) && walk(join(dir, head), tail)) return true
    let entries: string[] = []
    try {
      entries = readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
    } catch {
      return false
    }
    for (const name of entries) {
      if (name.startsWith('(') && walk(join(dir, name), rest)) return true
      if (rest.length > 0 && name.startsWith('[') && walk(join(dir, name), tail)) return true
    }
    return false
  }
  return roots.some((r) => walk(join(process.cwd(), r), segments))
}

// THE PRICING GRID (lib/pricing/pricing-grid.ts) — the guard that the public /pricing page can never
// drift from what the plans actually grant. The point of these tests is NOT to restate the grid's
// contents (that would just re-type the drift we are preventing); it is to prove the DERIVATION:
//
//   * change a tier depth key set, and the grid's cells change with it;
//   * every ADVERTISED tier (ADVERTISED_SPACE_PLANS + free + both member tiers) has a column, and a
//     tier the owner sells by hand rather than publishing has none;
//   * a crossed-out anchor appears exactly where the config carries one and nowhere else;
//   * the take-rate row is the real network rate the fee code charges;
//   * the page source contains no hard-coded dollar figure at all.

import { networkTakeRateBpsForPlan, networkTakeRateFromStored, yearlyFromMonthly } from '@/lib/billing/pricing-keys'
import { FOUNDING_RATE_NOTE, isBetaPricingActive } from './beta'
import { catalogConfigByKey, defaultCatalogConfig } from './catalog-config'
import { ADVERTISED_SPACE_PLANS, QUOTED_SPACE_PLANS, formatCents } from './display'
import { FEATURE_GATES, meetsGate } from './gates'
import {
  ADDON_ENTITLEMENT_KEYS,
  BUSINESS_DEPTH_ENTITLEMENT_KEYS,
  INDEPENDENT_DEPTH_ENTITLEMENT_KEYS,
  NETWORK_PLAN,
  SPACE_PLANS,
  SPACE_PLAN_LABEL,
  planEntitlementKeys,
  type SpacePlan,
} from './plans'
import { PRICING_DEFAULTS } from './settings'
import {
  BETA_RATE_NOTE,
  allOfferings,
  memberFeatureGrid,
  memberOfferings,
  planExtras,
  spaceFeatureGrid,
  spaceOfferings,
  type FeatureGrid,
  type PricingGridInput,
} from './pricing-grid'

const input: PricingGridInput = {
  values: PRICING_DEFAULTS,
  catalog: catalogConfigByKey(defaultCatalogConfig()),
}

/** The Space tiers the public grid SHOWS: the free baseline plus the advertised paid ladder.
 *
 *  🔴 DELIBERATELY NARROWER THAN SPACE_PLANS (owner ruling 2026-09-08, LIVE-227). SPACE_PLANS is every
 *  tier that EXISTS, including Independent, which is still sellable but only by hand: the standalone
 *  white-label site it is sold on renders "Coming soon", so publishing a price for it was the sharpest
 *  honesty risk in the repo. ADVERTISED_SPACE_PLANS (lib/pricing/display.ts) is the one list every
 *  public surface derives from, so this constant follows it rather than restating a ladder. Every
 *  column-by-column assertion below sweeps THIS, and `no public surface advertises a hand-sold tier`
 *  further down proves the difference is real rather than merely untested. */
const SHOWN_SPACE_PLANS: readonly SpacePlan[] = ['free', ...ADVERTISED_SPACE_PLANS, ...QUOTED_SPACE_PLANS]

/** Find one row anywhere in a grid by its key. */
function row(grid: FeatureGrid, key: string) {
  const found = grid.groups.flatMap((g) => g.rows).find((r) => r.key === key)
  expect(found, `row ${key} should exist`).toBeTruthy()
  return found!
}

/** The cell text for a row, keyed by column id. */
function cellsByColumn(grid: FeatureGrid, key: string): Record<string, string> {
  const r = row(grid, key)
  return Object.fromEntries(grid.columns.map((c, i) => [c.id, r.cells[i]!.text]))
}

// ── Every offering is present, priced, and detailed ─────────────────────────────────────────────────

describe('offerings: every sellable tier is on the page', () => {
  it('covers both member tiers and every ADVERTISED Space tier, in ladder order', () => {
    expect(memberOfferings(input).map((o) => o.id)).toEqual(['member', 'crew'])
    // The Space columns ARE the advertised ladder: adding a tier to ADVERTISED_SPACE_PLANS adds a
    // column here, and taking one off removes it from every public surface at once.
    expect(spaceOfferings(input).map((o) => o.tier)).toEqual([...SHOWN_SPACE_PLANS])
    expect(allOfferings(input)).toHaveLength(2 + SHOWN_SPACE_PLANS.length)
  })

  it('labels every Space column from the naming canon', () => {
    for (const o of spaceOfferings(input)) {
      expect(o.label).toBe(SPACE_PLAN_LABEL[o.tier as SpacePlan])
    }
  })

  it('gives every offering a price, a who-it-is-for line, and a CTA', () => {
    for (const o of allOfferings(input)) {
      expect(o.monthly.length).toBeGreaterThan(0)
      expect(o.forWho.length).toBeGreaterThan(0)
      expect(o.tagline.length).toBeGreaterThan(0)
      expect(o.cta.href.startsWith('/')).toBe(true)
      // startsWith('/') was the whole check, and it passed for '/join' back when that was
      // NOT a route (app/join/ held only [token]/), so the free plan's CTA 404'd on the
      // public pricing page. Resolve against the real app/ tree instead of trusting the
      // shape. (/join IS a real route now — the Funnels induction, ADR-1090 — which this
      // resolver sees through its (induction) route group.)
      expect(routeExists(o.cta.href), `${o.id} CTA points at a non-existent route: ${o.cta.href}`).toBe(true)
      // Voice: no em dashes anywhere in the offering copy (CONTENT-VOICE hard rule).
      expect(`${o.tagline} ${o.forWho} ${o.billing} ${o.takeRate}`).not.toContain('—')
    }
  })

  it('prices every offering from the config, never from a literal', () => {
    const [, crew] = memberOfferings(input)
    // Crew is pay-what-you-want: the configured amount is the FLOOR, so the label reads "from".
    expect(crew!.monthly).toBe(`from ${formatCents(PRICING_DEFAULTS.tier.crew.monthly_cents)}/mo`)
    // The CHARGED amount for a plan, resolved through the beta window exactly as effectiveTierPrice
    // does: during the window the founding `monthly_cents`, after it the `list_cents` anchor (which is
    // only ever set when it is strictly above the monthly). Written as a derivation, not as a pair of
    // numbers, so the owner closing the window early (2026-08-17) moves the expectation with the code.
    const betaActive = isBetaPricingActive()
    for (const o of spaceOfferings(input)) {
      if (o.tier === 'free') {
        expect(o.monthly).toBe('Free')
        continue
      }
      // Network is quoted (SCAN-961): its "from" price is NETWORK_PLAN, the one place it is written.
      if (o.tier === 'network') {
        expect(o.monthly).toBe(`from ${formatCents(NETWORK_PLAN.monthlyCents)}/mo`)
        continue
      }
      const price = PRICING_DEFAULTS.plan[o.tier as Exclude<SpacePlan, 'free' | 'network'>]
      // Collective's Founding intro stays open after the cutover (ADR-1760), so it is charged founding.
      const charged =
        betaActive || o.tier === 'collective' ? price.monthly_cents : Math.max(price.monthly_cents, price.list_cents ?? 0)
      expect(o.monthly).toBe(`${formatCents(charged)}/mo`)
      // Two months free, from the ONE piece of annual math the catalog itself uses. Reading
      // `price.annual_cents` would only be right in the window it was authored for.
      expect(o.yearly).toBe(`${formatCents(yearlyFromMonthly(charged))}/yr`)
    }
  })

  it('crowns exactly one card on the page, Business, where selling opens (LIVE-759)', () => {
    // One recommended card, not a pair: a pricing page that recommends two plans recommends neither.
    // The page float, the comparison emphasis, and the default-open mobile column all read THIS flag.
    expect(memberOfferings(input).filter((o) => o.featured).map((o) => o.id)).toEqual([])
    expect(spaceOfferings(input).filter((o) => o.featured).map((o) => o.id)).toEqual(['business'])
  })

  it('applies the operator-set trial to the paid Space plans only', () => {
    for (const o of spaceOfferings(input)) {
      // Network sells self-serve now, with the same trial as every Space plan.
      if (o.tier === 'free') expect(o.trial).toBeNull()
      else expect(o.trial).toBe(`${PRICING_DEFAULTS.trial.days}-day free trial.`)
    }
    // Members get no trial: the free tier is the trial.
    for (const o of memberOfferings(input)) expect(o.trial).toBeNull()
  })

  it('yearly is the operator-set two-months-free deal, computed from the config', () => {
    const monthsFree = PRICING_DEFAULTS.annual_discount.months_free
    for (const plan of ['business', 'nonprofit', 'independent'] as const) {
      const p = PRICING_DEFAULTS.plan[plan]
      expect(p.annual_cents).toBe(p.monthly_cents * (12 - monthsFree))
    }
  })
})

// ── The beta anchors, shown honestly and only where the config carries one ──────────────────────────
//
// THE WINDOW IS CLOSED (owner, 2026-08-17, ADR-1060): full price, no beta rate. So the state this page
// is actually IN is the closed one, and it is asserted first and hardest — including that the strike and
// its caption are GONE. The ADR-463 idiom itself is still live code (the window is one editable constant
// and the checkout still switches keys on it), so its open-window arm is kept alive by passing an
// explicit `betaActive: true` rather than by deleting the coverage. Each arm names its window; neither
// depends on the clock.

describe('beta pricing: the crossed-out anchor idiom (ADR-463)', () => {
  const open = { ...input, betaActive: true }
  const closed = { ...input, betaActive: false }
  /** Plans with a beta anchor (list_cents > monthly_cents). LIVE-228: none — Business is flat $49. */
  const anchored = (['business', 'nonprofit'] as const).filter(
    (p) => (PRICING_DEFAULTS.plan[p].list_cents ?? 0) > PRICING_DEFAULTS.plan[p].monthly_cents,
  )

  it('window OPEN: no advertised plan carries a struck anchor (LIVE-228 flat pricing)', () => {
    const byId = Object.fromEntries(spaceOfferings(open).map((o) => [o.id, o]))
    expect(anchored).toEqual([])
    for (const plan of ADVERTISED_SPACE_PLANS) {
      // The one exception is the Founding Collective rate (owner 2026-10-06): with the window open,
      // Collective shows its founding price against the list price it charges once the window shuts.
      if (plan === 'collective') {
        expect(byId[plan]!.listAnchor, plan).toBe(formatCents(PRICING_DEFAULTS.plan.collective.list_cents!))
        continue
      }
      expect(byId[plan]!.listAnchor, plan).toBeNull()
      expect(byId[plan]!.betaNote, plan).toBeNull()
    }
  })

  it('window CLOSED: the list price IS the price, and no strike or beta caption survives anywhere', () => {
    const byId = Object.fromEntries(spaceOfferings(closed).map((o) => [o.id, o]))
    for (const plan of anchored) {
      const list = PRICING_DEFAULTS.plan[plan].list_cents!
      // The number the checkout now charges, and its two-months-free yearly, both read from the config.
      expect(byId[plan]!.monthly, plan).toBe(`${formatCents(list)}/mo`)
      expect(byId[plan]!.monthlyCents, plan).toBe(list)
      expect(byId[plan]!.yearly, plan).toBe(`${formatCents(yearlyFromMonthly(list))}/yr`)
    }
    // 🔴 THE POINT OF THIS ARM. A closed window must leave nothing struck and nothing captioned: a
    // crossed-out $29 beside a charged $29, or a "Beta rate" line beside a rate that is no longer a beta
    // rate, is a false claim on the page that sells the plan. Swept across EVERY offering, not just the
    // two that moved, so the idiom cannot come back on a column nobody thought to check.
    // Collective is the one exception: its Founding intro is held open by FOUNDING_OPEN_ITEMS (ADR-1760),
    // so it keeps the $149 anchor over $99 and the FOUNDING_RATE_NOTE. "Beta pricing" is retired everywhere and the
    // one name is "Founding" (owner 2026-12-02, LIVE-2754), so no price, the Collective's included, may say beta.
    for (const o of allOfferings(closed)) {
      if (o.id === 'collective') {
        expect(o.listAnchor).not.toBeNull()
        expect(o.betaNote).toBe(FOUNDING_RATE_NOTE)
      } else if (o.id === 'network') {
        // The Network Founding offer is a first-year coupon, never a struck anchor, and it says "Founding".
        expect(o.listAnchor).toBeNull()
        expect(o.betaNote === null || /^Founding offer/.test(o.betaNote)).toBe(true)
      } else {
        expect(o.listAnchor, `${o.id} must carry no struck anchor once the window is closed`).toBeNull()
        expect(o.betaNote, `${o.id} must carry no beta caption once the window is closed`).toBeNull()
      }
      const copy = `${o.monthly} ${o.yearly ?? ''} ${o.billing} ${o.tagline} ${o.forWho} ${o.takeRate} ${o.betaNote ?? ''}`
      expect(copy, `${o.id}`).not.toContain(BETA_RATE_NOTE)
      expect(copy, `${o.id} must not frame its price as a beta rate`).not.toMatch(/beta/i)
    }
    // And no cell of either rendered comparison grid mentions one either.
    for (const grid of [spaceFeatureGrid(closed), memberFeatureGrid(closed)]) {
      for (const r of grid.groups.flatMap((g) => g.rows)) {
        for (const cell of r.cells) expect(cell.text, `row ${r.key}`).not.toMatch(/beta/i)
      }
    }
  })

  it('states the beta lock exactly where an anchor is, and nowhere else', () => {
    // Asserted in the OPEN window: with the window shut every anchor is null, so this would pass by
    // having nothing to say. The rule under test is the pairing, and only an open window exercises it.
    for (const o of allOfferings(open)) {
      if (o.id === 'network') {
        expect(o.betaNote === null || /^Founding offer/.test(o.betaNote)).toBe(true)
        continue
      }
      const note = o.id === 'collective' ? FOUNDING_RATE_NOTE : BETA_RATE_NOTE
      expect(o.betaNote).toBe(o.listAnchor ? note : null)
    }
    // The lock is the grandfather promise, not a countdown or a scarcity line.
    expect(BETA_RATE_NOTE).toMatch(/Pay for the Founding Year to lock it/)
    expect(FOUNDING_RATE_NOTE).toMatch(/Pay for the Founding Year to lock your rate/)
  })

  it('invents no beta rate for the free Space or Non Profit (single price, no strike)', () => {
    const byId = Object.fromEntries(spaceOfferings(open).map((o) => [o.id, o]))
    for (const id of ['free', 'nonprofit']) {
      expect(byId[id]!.listAnchor).toBeNull()
      expect(byId[id]!.betaNote).toBeNull()
    }
  })

  it('drops the anchor when the config no longer carries one (derived, not hard-coded)', () => {
    const flat = {
      ...open,
      values: {
        ...PRICING_DEFAULTS,
        plan: { ...PRICING_DEFAULTS.plan, business: { monthly_cents: 4900, annual_cents: 49000 } },
      },
    }
    const business = spaceOfferings(flat).find((o) => o.id === 'business')!
    expect(business.listAnchor).toBeNull()
    expect(business.betaNote).toBeNull()
    expect(business.monthly).toBe(`${formatCents(4900)}/mo`)
  })
})

// ── The grid derives from the entitlement key sets ──────────────────────────────────────────────────

describe('feature grid: cells derive from the tier depth key sets', () => {
  const grid = spaceFeatureGrid(input)

  it('has one column per ADVERTISED Space tier and at least one row per group', () => {
    expect(grid.columns.map((c) => c.tier)).toEqual([...SHOWN_SPACE_PLANS])
    expect(grid.groups.length).toBeGreaterThanOrEqual(8)
    for (const g of grid.groups) expect(g.rows.length).toBeGreaterThan(0)
  })

  it('gives every row exactly one cell per column', () => {
    for (const g of grid.groups) {
      for (const r of g.rows) expect(r.cells).toHaveLength(grid.columns.length)
    }
  })

  it('an entitlement row is included exactly where the depth key set grants it', () => {
    // Spot the three depth sets through three rows that separate them.
    expect(cellsByColumn(grid, 'crm')).toEqual({
      free: 'Not included',
      business: 'Included',
      collective: 'Included',
      nonprofit: 'Included',
      network: 'Included',
    })
    expect(cellsByColumn(grid, 'team')).toEqual({
      free: 'Not included',
      business: 'Included',
      collective: 'Included',
      nonprofit: 'Included',
      network: 'Included',
    })
    // The third separator used to be `whitelabel`, the key that split Independent from Collective.
    // With Independent off the advertised ladder that row read "Not included" in every column, so it
    // was removed with the tier (LIVE-227) and `space_full_website` separates free from paid instead.
    expect(cellsByColumn(grid, 'space_full_website')).toEqual({
      free: 'Not included',
      business: 'Included',
      collective: 'Included',
      nonprofit: 'Included',
      network: 'Included',
    })
    expect(grid.groups.flatMap((g) => g.rows).map((r) => r.key)).not.toContain('whitelabel')
  })

  it('EVERY entitlement-backed row agrees with planEntitlementKeys, key by key', () => {
    // The whole point: no cell is typed by hand, so each one must equal the key-set answer.
    const entitlementRows: [string, string][] = [
      ['crm', 'crm'],
      // Playbooks are shown by the CRM row since LIVE-3671; both ride the same depth set.
      ['crm', 'crm.playbooks'],
      ['reporting', 'reporting'],
      ['space_full_website', 'space_full_website'],
      ['team', 'team'],
      ['program', 'program'],
    ]
    for (const [rowKey, entitlementKey] of entitlementRows) {
      const cells = cellsByColumn(grid, rowKey)
      for (const plan of SHOWN_SPACE_PLANS) {
        const granted = planEntitlementKeys(plan).includes(entitlementKey)
        expect(cells[plan], `${rowKey} @ ${plan}`).toBe(granted ? 'Included' : 'Not included')
      }
    }
  })

  it('covers every key an ADVERTISED tier grants with a row (no silent gap)', () => {
    // 🔴 SCOPED TO WHAT THE PAGE SELLS, and that is the whole point of the guard. It asks "does a
    // reader comparing plans see every capability a plan they can buy actually grants". Sweeping the
    // Independent depth set too would demand a row for `whitelabel`, which no advertised tier grants,
    // and the row that satisfied it read "Not included" in all four columns (LIVE-227). Derived from
    // the columns themselves rather than a hand-listed set, so restoring a tier restores its keys here.
    const rowKeys = new Set(grid.groups.flatMap((g) => g.rows).map((r) => r.key))
    const advertisedKeys = new Set(grid.columns.flatMap((c) => planEntitlementKeys(c.tier as SpacePlan)))
    // A key may be shown by the METER row that measures it (the five-tier ladder opened campaigns and
    // automation to the free Space, so the honest row is the allowance, not a yes/no), and the AI keys
    // Collective includes are the add-on row. Multiple pipelines are off the page by owner ruling
    // (2026-10-06) until the feature is built, so that one key is exempt by name.
    const shownBy: Record<string, string> = {
      email: 'space_campaigns_month',
      // Playbooks share the CRM's depth and are named in its row (LIVE-3671).
      'crm.playbooks': 'crm',
      automation: 'space_automations_active',
      // Resonance is part of Vera, included on every paid plan since the add-on left sale (LIVE-3670).
      'crm.resonance': 'vera',
      'crm.resonance_ai': 'vera',
    }
    const offPageByRuling = new Set(['multi_pipeline'])
    const missing = [...advertisedKeys].filter(
      (k) => !rowKeys.has(k) && !rowKeys.has(shownBy[k] ?? '') && !offPageByRuling.has(k),
    )
    expect(missing, 'every key an advertised tier grants needs a grid row').toEqual([])
    expect(rowKeys.has('multi_pipeline')).toBe(false)
    expect(rowKeys.has('space_multi_pipeline')).toBe(false)
    // NON-VACUITY: the set is real and is exactly Collective depth (Business plus the AI keys and the
    // custom domain, LIVE-821).
    expect([...advertisedKeys].sort()).toEqual(
      [...new Set([...BUSINESS_DEPTH_ENTITLEMENT_KEYS, ...ADDON_ENTITLEMENT_KEYS.ai, ...ADDON_ENTITLEMENT_KEYS.custom_domain])].sort(),
    )
    // And the one key the advertised ladder does NOT grant is the one that lost its row.
    expect(advertisedKeys.has('whitelabel')).toBe(false)
    expect(INDEPENDENT_DEPTH_ENTITLEMENT_KEYS).toContain('whitelabel')
  })

  it('a gate row agrees with the real FEATURE_GATES minimum', () => {
    for (const feature of ['space_collaborators', 'space_membership_tickets']) {
      const cells = cellsByColumn(grid, feature)
      for (const plan of SHOWN_SPACE_PLANS) {
        const allowed = meetsGate(FEATURE_GATES[feature]!, { plan })
        expect(cells[plan], `${feature} @ ${plan}`).toBe(allowed ? 'Included' : 'Not included')
      }
    }
  })

  it('the take-rate row IS take_rate.network_bps, tier by tier (never a typed ladder)', () => {
    // Pinning the numbers here is how the retired ladder ("Free Space 10%, Collective 3%") survived a
    // rate change: the test restated the very literals it was meant to guard. The row must equal what the
    // config carries, so an owner rate change moves the page and this test together (ADR-913).
    // Only a plan that takes payments has a fee (ADR-1709); the free Space takes donations and tips
    // (ADR-1978). A selling plan states the finder's fee with its cap, both read from the vector.
    const ladder = networkTakeRateFromStored(PRICING_DEFAULTS.take_rate)
    const cells = cellsByColumn(grid, 'take_rate')
    const offerings = spaceOfferings(input)
    const freeLine = 'Donations and tips only, with Crew. 0% on your own people, plus card processing'
    const capLabel = '$' + String(ladder.capCents / 100)
    for (const plan of SHOWN_SPACE_PLANS) {
      const sells = offerings.find((o) => o.id === plan)!.sells
      const bps = networkTakeRateBpsForPlan(plan, ladder)
      const selling = bps > 0 ? `${bps / 100}% once, never more than ${capLabel}` : 'No finder’s fee'
      expect(cells[plan], `take_rate @ ${plan}`).toBe(sells ? selling : freeLine)
    }
    expect(cells.free).toBe(freeLine)
  })

  it('holds the model invariants: one finder’s fee on every paying plan, and Non Profit pays none (ADR-1978)', () => {
    const net = PRICING_DEFAULTS.take_rate.network_bps
    // Non Profit takes nothing.
    expect(net.nonprofit).toBe(0)
    // One rate, whatever the plan: the 5 / 3 / 2 ladder is retired, so no plan buys a lower fee.
    expect(net.free).toBe(net.paid)
    expect(net.paid).toBe(net.collective)
    expect(net.collective).toBe(net.network)
    for (const plan of ['business', 'independent', 'collective', 'network'] as const) {
      expect(networkTakeRateBpsForPlan(plan, networkTakeRateFromStored(PRICING_DEFAULTS.take_rate)), plan).toBe(net.paid)
    }
    // The finder's fee is the number the whole funnel quotes, so it is stated once, here.
    expect(net.paid).toBe(1000)
    expect(PRICING_DEFAULTS.take_rate.finder_bps).toBe(1000)
    expect(PRICING_DEFAULTS.take_rate.finder_cap_cents).toBe(2000)
  })

  it('a meter row reads the tier rung on the usage ladder, not a typed number', () => {
    const contacts = cellsByColumn(grid, 'space_crm')
    expect(contacts.free).toBe('Up to 250 contacts')
    expect(contacts.business).toBe('Up to 5,000 contacts')
    // A plan between two rungs reads the lower rung, exactly as the enforcement seam resolves it.
    expect(contacts.nonprofit).toBe('Up to 5,000 contacts')
    const sends = cellsByColumn(grid, 'space_email')
    expect(sends.free).toBe('Up to 1,000 sends/mo')
    // Every published allowance fits under the 500-a-day per-Space throttle (LIVE-3671).
    expect(sends.business).toBe('Up to 10,000 sends/mo')
    expect(sends.collective).toBe('Up to 15,000 sends/mo')
  })
})

// ── The add-ons are integrated, priced from config; seats are included, never sold ──────────────────

describe('the add-ons and the included seats', () => {
  const grid = spaceFeatureGrid(input)

  it('shows Vera as included, fair use, on every column, and sells no AI add-on (LIVE-3670)', () => {
    const cells = cellsByColumn(grid, 'vera')
    expect(cells.free).toBe('10 messages a day')
    for (const plan of ADVERTISED_SPACE_PLANS) expect(cells[plan], `vera @ ${plan}`).toBe('Included, fair use')
    const rowKeys = grid.groups.flatMap((g) => g.rows).map((r) => r.key)
    for (const gone of ['addon_ai', 'space_vera', 'space_crm_resonance_ai']) expect(rowKeys).not.toContain(gone)
  })

  it('prices the custom domain add-on from the catalog on Business and reads Included on Collective (LIVE-821)', () => {
    const cells = cellsByColumn(grid, 'custom_domain')
    const price = formatCents(input.catalog.addon_custom_domain.month.foundingCents)
    expect(cells.free).toBe('Not sold on the free plan')
    expect(cells.business).toBe(`Add-on, ${price}/mo`)
    expect(cells.collective).toBe('Included')
    const domain = planExtras(input).find((e) => e.key === 'custom_domain')!
    expect(domain.price).toContain(price)
    expect(domain.availability).toContain('Optional on Business')
    expect(domain.availability).toContain('Included with Collective')
    expect(domain.availability).not.toMatch(/\u2014/)
    // Non Profit buys both add-ons like Business (owner ruling 2026-10-06 22:37).
    expect(domain.availability).toBe('Optional on Business and Non Profit. Included with Collective.')
    expect(planExtras(input).some((e) => e.key === 'ai')).toBe(false)
  })

  it('carries the old AI add-on keys in every paid base, so Vera is a plan tool and never a purchase (LIVE-3670)', () => {
    for (const plan of SPACE_PLANS.filter((p) => p !== 'free')) {
      const keys = planEntitlementKeys(plan)
      for (const k of ADDON_ENTITLEMENT_KEYS.ai) expect(keys, `${k} @ ${plan}`).toContain(k)
    }
  })

  it('sells no seats: the grid has no extra-seat row and the extras carry no seat card (ADR-1810)', () => {
    expect(grid.groups.flatMap((g) => g.rows).some((r) => r.key === 'seats')).toBe(false)
    expect(planExtras(input).some((e) => e.key === 'seats')).toBe(false)
    expect(planExtras(input).map((e) => e.key)).toEqual(['custom_domain'])
    const included = cellsByColumn(grid, 'space_team')
    for (const plan of SHOWN_SPACE_PLANS) expect(included[plan], `space_team @ ${plan}`).not.toMatch(/per seat/)
  })

  it('states the extra with a price line and a derived availability line', () => {
    const domain = planExtras(input).find((e) => e.key === 'custom_domain')!
    expect(domain.price).toContain(formatCents(input.catalog.addon_custom_domain.month.foundingCents))
    expect(domain.availability).toContain('Business')
    for (const e of planExtras(input)) expect(`${e.price} ${e.availability} ${e.detail}`).not.toContain('—')
  })
})

// ── The member grid ─────────────────────────────────────────────────────────────────────────────────

describe('member grid: Member and Crew on the personal ladder', () => {
  const grid = memberFeatureGrid(input)

  it('has the two member columns', () => {
    expect(grid.columns.map((c) => c.id)).toEqual(['member', 'crew'])
  })

  // 🔴 THE 'rewards' GROUP IS GONE (ADR-1295, owner ruling 2026-09-09, OWN-071). Its two rows were
  // sourced from the `gamification_full` and `vault_cash_in` gates, and both gates were deleted: the
  // Quest is a side thing we all do together. A row whose gate no longer exists reads "Included" in
  // every column, which is a comparison table describing a distinction that no longer exists.
  it('does not sell the Quest back to a member', () => {
    for (const key of ['gamification_full', 'vault_cash_in']) {
      expect(FEATURE_GATES).not.toHaveProperty(key)
      expect(grid.groups.some((g) => g.rows.some((r) => r.key === key))).toBe(false)
    }
    expect(grid.groups.map((g) => g.key)).not.toContain('rewards')
  })

  it('says a free Space is open to anyone (Crew is not required to run one)', () => {
    expect(cellsByColumn(grid, 'space')).toEqual({ member: 'Included', crew: 'Included' })
  })

  it('quotes no rate on either member column: personal selling is off, tips come with Crew at 0% (ADR-1709, ADR-1978)', () => {
    // 🔴 THE FOURTH TURN OF THIS TEST. ADR-913 had the free column say selling was not included,
    // ADR-914 had both columns sell at a rate, and ADR-1709 turns personal selling off on every
    // personal tier. The personal rungs stay in the vector as default-deny values, so neither column
    // may quote them. THE FIFTH TURN (ADR-1978): only a paying account takes money, so tips come with
    // Crew and the free membership takes none.
    expect(grid.groups.flatMap((g) => g.rows).map((r) => r.key)).not.toContain('take_rate')
    expect(cellsByColumn(grid, 'tips')).toEqual({ member: 'Comes with Crew', crew: 'Included, no platform fee, plus card processing' })
  })

  it('takes no payments on a member column: selling runs through a Space on Business', () => {
    expect(cellsByColumn(grid, 'payments')).toEqual({ member: 'No payments', crew: 'Tips only' })
    expect(grid.groups.flatMap((g) => g.rows).map((r) => r.key)).not.toContain('sell_anything')
  })

  it('🔴 no member column anywhere on the grid says selling is unavailable in the old words', () => {
    // The ladder says "tips only", which names what a member DOES get; the bare old refusal stays out.
    for (const r of grid.groups.flatMap((g) => g.rows)) {
      for (const cell of r.cells) {
        expect(cell.text, `row ${r.key}`).not.toMatch(/selling is not included/i)
      }
    }
  })

  it('states no payments on Member and tips only on Crew, with no personal rung quoted', () => {
    for (const o of memberOfferings(input)) {
      expect(o.takeRate).toBe(
        o.id === 'member' ? 'No payments. Tips come with Crew, at 0% plus card processing' : 'Tips only, no platform fee (0%), plus card processing',
      )
      expect(o.sells).toBe(false)
      expect(o.networkRateBps).toBe(0)
      expect(o.takeRate).not.toContain(`${PRICING_DEFAULTS.take_rate.member_free_bps / 100}%`)
      expect(o.takeRate).not.toContain(`${PRICING_DEFAULTS.take_rate.member_bps / 100}%`)
    }
  })
})

// ── Derivation, proven: move a key, the grid moves ──────────────────────────────────────────────────

describe('derivation guard: changing a depth key set changes the grid', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => vi.doUnmock('./plans'))

  it('flips a cell when a key moves into a lower tier depth set', async () => {
    const actual = await vi.importActual<typeof import('./plans')>('./plans')
    vi.doMock('./plans', () => ({
      ...actual,
      // Team folded down into free for this derivation proof.
      planEntitlementKeys: (plan: SpacePlan) =>
        plan === 'free' ? [...actual.planEntitlementKeys('free'), 'team'] : actual.planEntitlementKeys(plan),
    }))
    const mod = await import('./pricing-grid')
    const moved = mod.spaceFeatureGrid(input)
    const cells = Object.fromEntries(
      moved.columns.map((c, i) => [c.id, row(moved, 'team').cells[i]!.text]),
    )
    expect(cells.free).toBe('Included')
    expect(cellsByColumn(spaceFeatureGrid(input), 'team').free).toBe('Not included')
  })

  it('flips the custom domain row to Included when its key joins a tier base', async () => {
    const actual = await vi.importActual<typeof import('./plans')>('./plans')
    vi.doMock('./plans', () => ({
      ...actual,
      planEntitlementKeys: (plan: SpacePlan) =>
        plan === 'business'
          ? [...actual.BUSINESS_DEPTH_ENTITLEMENT_KEYS, ...actual.ADDON_ENTITLEMENT_KEYS.custom_domain]
          : actual.planEntitlementKeys(plan),
    }))
    const mod = await import('./pricing-grid')
    const moved = mod.spaceFeatureGrid(input)
    const cells = Object.fromEntries(moved.columns.map((c, i) => [c.id, row(moved, 'custom_domain').cells[i]!.text]))
    expect(cells.business).toBe('Included')
    expect(cells.nonprofit).toContain('Add-on')
  })
})

// ── The grid obeys the OPERATOR's gates, not just the code map (ADR-880) ────────────────────────────
// featureAllowed resolves mergeGate(feature, await loadFeatureGateOverrides()); the grid used to read
// FEATURE_GATES directly, so an operator who RAISED a gate at /admin/pricing left this page promising
// a feature the product would then refuse. The page resolves the overrides and threads them in.

describe('operator gate overrides move the comparison cell', () => {
  it('raising space_storefront to collective drops the Business and Non Profit cells to Not included', () => {
    // Shop checkout sits at Business since ADR-1709 (LIVE-753).
    expect(cellsByColumn(spaceFeatureGrid(input), 'space_storefront').free).toBe('Not included')
    expect(cellsByColumn(spaceFeatureGrid(input), 'space_storefront').nonprofit).toBe('Included')
    // Non Profit sits beside Business on the capability ladder (ADR-1709), so the override that splits
    // them now is a Collective floor.
    const raised = spaceFeatureGrid({
      ...input,
      gateOverrides: { space_storefront: { minEntitlement: 'collective' } },
    })
    const cells = cellsByColumn(raised, 'space_storefront')
    expect(cells.free).toBe('Not included')
    expect(cells.business).toBe('Not included')
    expect(cells.nonprofit).toBe('Not included')
    // The unmocked grid still reads the code answer, so this is the override talking.
    expect(cellsByColumn(spaceFeatureGrid(input), 'space_storefront').business).toBe('Included')
  })

  it('DISABLING a gate opens the row on every column (a disabled gate never blocks)', () => {
    const opened = spaceFeatureGrid({
      ...input,
      gateOverrides: { space_collaborators: { enabled: false } },
    })
    expect(cellsByColumn(opened, 'space_collaborators').free).toBe('Included')
    expect(cellsByColumn(spaceFeatureGrid(input), 'space_collaborators').free).toBe('Not included')
  })

  // 🔴 THE MEMBER-LADDER OVERRIDE CASE MOVED OFF A DELETED GATE (ADR-1295). It used to disable
  // `gamification_full`; that gate is gone, and the member grid now carries no gate-sourced row at
  // all, so the same mechanism is demonstrated on the space ladder above. Kept as an assertion that
  // the member grid is genuinely gate-free rather than accidentally so.
  it('the member grid has no gate-sourced row left to override', () => {
    const rows = memberFeatureGrid(input).groups.flatMap((g) => g.rows)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some((r) => r.key === 'gamification_full' || r.key === 'vault_cash_in')).toBe(false)
  })

  it('an INVALID override never widens a gate (mergeGate validates the ladder)', () => {
    const nonsense = spaceFeatureGrid({
      ...input,
      gateOverrides: { space_collaborators: { minEntitlement: 'not-a-tier' } },
    })
    expect(cellsByColumn(nonsense, 'space_collaborators').free).toBe('Not included')
  })

  it('no overrides is exactly the code map (today\'s behavior, unchanged)', () => {
    expect(spaceFeatureGrid({ ...input, gateOverrides: {} })).toEqual(spaceFeatureGrid(input))
  })
})

// ── A HAND-SOLD TIER REACHES NO PUBLIC SURFACE ──────────────────────────────────────────────────────
//
// 🔴 THE CONSEQUENCE, NOT THE TITLE (owner ruling 2026-09-08, LIVE-227). It is not enough that the
// column assertions above stopped naming Independent: a sweep that only checks what it was told to
// check passes by being narrow. This block walks EVERY string the public model can produce and fails
// on the tier's name, its price, or the entitlement key it is sold on appearing anywhere in it, plus
// the /pricing page source itself.
//
// WHY THE TIER STILL EXISTS. Independent is sellable, by hand: the catalog item, its four Stripe
// prices, its entitlement depth and its plan rank are all untouched, so a Space the crew sells it to
// gets exactly what it pays for. What is not true yet is the standalone white-label site the tier is
// sold on (app/sites/[slug]/page.tsx still renders "Coming soon"), which is why advertising it was the
// sharpest honesty risk in the repo. The NON-VACUITY arm below proves the tier is still fully modelled,
// so this file is measuring a display decision rather than a deleted plan.

describe('the hand-sold Independent tier is on no public pricing surface', () => {
  /** Every string the public pricing model can hand a visitor or an answer engine. */
  function publicStrings(): string[] {
    const out: string[] = []
    const walk = (v: unknown): void => {
      if (typeof v === 'string') out.push(v)
      else if (Array.isArray(v)) v.forEach(walk)
      else if (v && typeof v === 'object') Object.values(v).forEach(walk)
    }
    for (const betaActive of [true, false]) {
      const i: PricingGridInput = { ...input, betaActive }
      walk(allOfferings(i))
      walk(spaceFeatureGrid(i))
      walk(memberFeatureGrid(i))
      walk(planExtras(i))
    }
    return out
  }

  it('names the tier nowhere in the offerings, the grids, or the add-on cards', () => {
    for (const text of publicStrings()) {
      expect(text, `"${text}" names a tier that is not sold publicly`).not.toMatch(/independent/i)
    }
  })

  it('quotes its price nowhere either, at either interval or in cents', () => {
    const price = PRICING_DEFAULTS.plan.independent
    for (const text of publicStrings()) {
      expect(text, `"${text}" quotes the hand-sold tier's price`).not.toContain(formatCents(price.monthly_cents))
    }
    for (const o of allOfferings(input)) expect(o.monthlyCents).not.toBe(price.monthly_cents)
  })

  it('has no column for it on either comparison grid', () => {
    for (const grid of [spaceFeatureGrid(input), memberFeatureGrid(input)]) {
      expect(grid.columns.map((c) => c.tier)).not.toContain('independent')
      expect(grid.columns.map((c) => c.id)).not.toContain('independent')
    }
  })

  it('leaves no empty column behind: every grid column still has a matching offering', () => {
    // The failure mode this catches is a grid that dropped the tier from its ladder but kept a header,
    // which renders as a column of blanks under a plan name nobody can buy.
    const byId = new Map(spaceOfferings(input).map((o) => [o.id, o]))
    for (const c of spaceFeatureGrid(input).columns) {
      expect(byId.get(c.id), `column ${c.id} has no offering behind it`).toBeTruthy()
    }
  })

  it('NON-VACUITY: the tier is still fully priced, entitled and ranked, it is just not advertised', () => {
    // Every one of these is what "sold by hand" needs to keep working. If a later change actually
    // deletes the tier, this arm fails and says so, rather than the removal passing as more of the
    // same cleanup.
    expect(SPACE_PLANS).toContain('independent')
    expect(SPACE_PLAN_LABEL.independent).toBe('Independent')
    expect(PRICING_DEFAULTS.plan.independent.monthly_cents).toBeGreaterThan(0)
    expect(planEntitlementKeys('independent')).toContain('whitelabel')
    // And the sweep above can genuinely fail: the tier's own name and price are real strings that a
    // ladder including it would print.
    expect(SPACE_PLAN_LABEL.independent).toMatch(/independent/i)
  })
})

// ── The page itself carries no price ────────────────────────────────────────────────────────────────

describe('source-shape guard: /pricing hard-codes no money', () => {
  const pagePath = join(process.cwd(), 'app', '(marketing)', 'pricing', 'page.tsx')
  const source = readFileSync(pagePath, 'utf8')

  it('contains no dollar literal at all (every figure formats from config)', () => {
    // Strip comments first: a comment may legitimately explain the ladder in dollars.
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    const literals = code.match(/\$\s?\d[\d,]*(\.\d+)?/g) ?? []
    expect(literals, 'prices must come from the pricing config, never a literal').toEqual([])
  })

  it('quotes no bare percentage either (the take-rate comes from take_rate.network_bps)', () => {
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    expect(code.match(/\b\d{1,2}%/g) ?? []).toEqual([])
  })

  it('resolves the beta window and the operator gate overrides, and hands BOTH to the grid (ADR-880)', () => {
    // A page that resolves either one differently from the product is a page that lies: the price it
    // prints must be the one the checkout takes, and the gate it promises must be the one enforced.
    expect(source).toContain('isBetaPricingActive()')
    expect(source).toContain('loadFeatureGateOverrides()')
    expect(source).toContain('betaActive')
    expect(source).toContain('gateOverrides')
  })

  it('renders the grid from the pure model, not a hand-rolled table of tiers', () => {
    expect(source).toContain('pricing-grid')
    // The retired per-business-style package strip is gone (the grid carries that weight now).
    expect(source).not.toContain('loadoutStrip')
    expect(source).not.toContain('By who you are')
  })
})
