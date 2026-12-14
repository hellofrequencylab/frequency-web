import { describe, it, expect } from 'vitest'
import {
  PERSONA_LOADOUTS,
  pricingTiers,
  tierHeadline,
  tierListAnchor,
  loadoutStrip,
  pricingLadderSummary,
  proAddonPrice,
} from './pricing-page'
import { spaceOfferings } from './pricing-grid'
import { PRICING_DEFAULTS } from './defaults'
import { pricingCatalog } from './pricing-page'

// The PURE pricing-page model: the tier table, the loadout-strip math, and the answer-engine ladder
// summary. No IO, no React, no Stripe.
//
// PROVENANCE (Phase 7 deletion sweep): these blocks used to live in lib/marketing/personas.test.ts,
// alongside tests for a SECOND persona registry (lib/marketing/personas.ts) that nothing imported.
// That orphan registry was deleted; this coverage was NOT, because it is the only test anywhere that
// locks pricingTiers / tierHeadline / tierListAnchor / loadoutStrip / proAddonPrice. It lives here, next
// to the module it covers, so a change to lib/pricing/pricing-page.ts is caught by a file named after it.

// A single source for the em-dash guard (the locked voice rule, docs/CONTENT-VOICE §10).
function hasEmDash(s: string): boolean {
  return s.includes('—') || s.includes('–')
}

describe('loadout-strip math (computed from the catalog, never hardcoded)', () => {
  // LIVE-228: Business is $49 flat. Vera AI left sale (LIVE-3670), so every Business persona is $49.
  it('matches the doors: every Business persona is $49 (list), Vera included', () => {
    const expected: Record<string, string> = {
      'coaches-and-healers': '$49/mo',
      studios: '$49/mo',
      'event-hosts': '$49/mo',
    }
    // Explicitly the closed window, so the row this asserts is the one the owner's decision produces
    // rather than whatever the clock happens to say.
    const strip = loadoutStrip(false)
    for (const [slug, label] of Object.entries(expected)) {
      const row = strip.find((r) => r.id === slug)
      expect(row, slug).toBeDefined()
      expect(row!.totalLabel, slug).toBe(label)
    }
  })

  it('renders the Nonprofit row as a flat $39/mo figure (ADR-811, never per seat)', () => {
    const np = loadoutStrip().find((r) => r.id === 'nonprofits')!
    expect(np.totalLabel).toBe('$39/mo')
  })

  it('every shared loadout row has a strip row of the same id (no dead loadout)', () => {
    const strip = loadoutStrip()
    for (const l of PERSONA_LOADOUTS) {
      expect(strip.find((r) => r.id === l.slug), l.slug).toBeDefined()
    }
  })
})

describe('pricing table model', () => {
  it('leads with Free Space and carries the whole ADVERTISED ladder (owner, 2026-07 / LIVE-227)', () => {
    const tiers = pricingTiers(true)
    // Collective is advertised again from LIVE-759 (ADR-1709).
    // Network joins after the advertised ladder, quoted until its Stripe price exists (SCAN-961).
    expect(tiers.map((t) => t.id)).toEqual(['free', 'business', 'collective', 'nonprofit', 'network'])
    // Business is the highlighted Space column (LIVE-228: the one paid advertised tier at $49).
    expect(tiers.map((t) => [t.id, t.featured])).toContainEqual(['business', true])
    expect(tiers.filter((t) => t.featured).map((t) => t.id)).toEqual(['business'])
    // Phase 5 (ADR-916): the columns are DERIVED from pricing-grid spaceOfferings, so the table cannot
    // hold a tier the grid does not, or omit one it does. Independent is on NO public surface (owner
    // ruling 2026-09-08, LIVE-227): it is still sellable, by hand, and its catalog item and Stripe
    // prices are untouched, but the standalone white-label site it is sold on is not finished, so it
    // is not advertised anywhere.
    expect(tiers.some((t) => (t.id as string) === 'independent')).toBe(false)
    for (const t of tiers) expect(t).not.toHaveProperty('preview')
  })

  it('the Free Space column reads Free at both intervals, with no anchor and no add-on cells', () => {
    const free = pricingTiers(true).find((t) => t.id === 'free')!
    expect(tierHeadline(free, 'month')).toBe('Free')
    expect(tierHeadline(free, 'year')).toBe('Free')
    expect(tierListAnchor(free, 'month')).toBeNull()
    expect(free.addons).toEqual([])
  })

  it('Business reads a plain $49/mo with NO strike (LIVE-228 flat pricing)', () => {
    const biz = pricingTiers(true).find((t) => t.id === 'business')!
    expect(tierHeadline(biz, 'month')).toBe('$49/mo')
    expect(biz.price.month.listCents).toBe(4900)
    expect(tierListAnchor(biz, 'month')).toBeNull()
  })

  it('after beta auto-revert: Business shows list only, no strike (LIVE-228)', () => {
    const tiers = pricingTiers(false) // beta window closed
    const biz = tiers.find((t) => t.id === 'business')!
    expect(tierHeadline(biz, 'month')).toBe('$49/mo')
    expect(tierListAnchor(biz, 'month')).toBeNull()
  })

  it('Non Profit headline reads $39/mo flat regardless of the beta window (ADR-811)', () => {
    for (const beta of [true, false]) {
      const np = pricingTiers(beta).find((t) => t.id === 'nonprofit')!
      expect(tierHeadline(np, 'month')).toBe('$39/mo')
      expect(tierListAnchor(np, 'month')).toBeNull() // flat, never a beta discount
    }
  })

  it('the AI Engine add-on price matches the ladder (the only metered add-on, ADR-472)', () => {
    expect(proAddonPrice('ai')).toBe('+$20/mo')
  })

  it('every persona loadout uses only the AI Engine add-on (ADR-472)', () => {
    for (const l of PERSONA_LOADOUTS) {
      for (const addon of l.addons) expect(addon).toBe('ai')
    }
  })

  // LIVE-2904 (owner 2026-12-02): the summary names the three plans, Crew, Business and Collective, and
  // carries joining, Non Profit and Network on one line beside them. This pinned the old seven-rung ladder
  // (a Free Space line, a Member line and a Non Profit line), which the owner asked to change.
  it('the answer-engine summary has no em dashes and lists the three plans, the line beside them, add-ons', () => {
    const lines = pricingLadderSummary()
    expect(lines.some((l) => l.startsWith('- Crew:'))).toBe(true)
    expect(lines.some((l) => l.startsWith('- Business:'))).toBe(true)
    expect(lines.some((l) => l.startsWith('- Collective:'))).toBe(true)
    expect(lines.some((l) => l.startsWith('- Free Space:'))).toBe(false)
    expect(lines.some((l) => l.startsWith('- Member:'))).toBe(false)
    expect(lines.some((l) => l.includes('Joining is free, and it is not a plan.') && l.includes('Non Profit is a switch'))).toBe(true)
    expect(lines.some((l) => l.includes('Supporter'))).toBe(false)
    // Vera is included on every paid plan, no add-on (ADR-2018, LIVE-3682); this pinned the old "Vera AI included" Collective line.
    // LIVE-3812 (owner ruling 2026-12-14): the free-Space doors line, where a Space is free and Crew backs the work.
    expect(lines.some((l) => l.includes('Every paid plan has every tool, Vera included'))).toBe(true)
    expect(lines.some((l) => l.includes('Vera AI'))).toBe(false)
    expect(lines.some((l) => l.includes('Operator seats:'))).toBe(true)
    for (const l of lines) expect(hasEmDash(l)).toBe(false)
  })
})

// ── The meta description has to FIT (ADR-919) ───────────────────────────────────────────────────
//
// /pricing's description was 372 characters, so every figure the derivation work produced sat past the
// ~155-160 character SERP cut and truncation began mid-sentence. The one thing that page exists to
// publish was the part nobody would ever read. Length is a correctness property here, not polish.
describe('the /pricing meta description fits in a search result', () => {
  it('stays under the SERP cut while still carrying the ladder', () => {
    const ladder = spaceOfferings({ values: PRICING_DEFAULTS, catalog: pricingCatalog(), betaActive: true })
      .filter((o) => o.monthlyCents > 0)
      .map((o) => `${o.label} ${o.monthly}`)
      .join(', ')
    const description = `We take nothing on your own people, ever. Selling is free on every plan. ${ladder}.`
    expect(description.length).toBeLessThanOrEqual(160)
    // And it must still be worth the space: the promise AND a real price.
    expect(description).toContain('nothing on your own people')
    expect(description).toMatch(/\$\d/)
  })
})
