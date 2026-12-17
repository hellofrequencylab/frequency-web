import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { catalogConfigByKey, defaultCatalogConfig, PWYW_CONFIG_DEFAULT } from '@/lib/pricing/catalog-config'
import { PRICING_DEFAULTS } from '@/lib/pricing/settings'
import { memberOfferings, pricingCompareGrid, spaceOfferings, type PricingGridInput } from '@/lib/pricing/pricing-grid'
import { pricingFaq } from '@/app/(marketing)/pricing/pricing-faq'
import { pricingAddOns } from '@/lib/pricing/pricing-addons'
import { FrequencyPricing, splitPrice } from './frequency-pricing'

// THE /pricing BODY ON FREQUENCY. A full-page capture showed "Every feature, every plan." and the FAQ
// twice; these pin that the body renders each once, and pin the plan card and the section rhythm the
// polish pass gave it (one featured card, a split price, no section zeroing its own top).

const input: PricingGridInput = { values: PRICING_DEFAULTS, catalog: catalogConfigByKey(defaultCatalogConfig()) }

function render() {
  return renderToStaticMarkup(
    <FrequencyPricing
      members={memberOfferings(input)}
      spaces={spaceOfferings(input)}
      grid={pricingCompareGrid(input)}
      faq={pricingFaq(input)}
      yearlyNote="Yearly is two months free."
      addOns={pricingAddOns(input)}
      crewAmounts={{ cents: PWYW_CONFIG_DEFAULT.presetCents, suggested: PWYW_CONFIG_DEFAULT.suggestedCents, minCents: PWYW_CONFIG_DEFAULT.minCents }}
    />,
  )
}

const count = (html: string, needle: string) => html.split(needle).length - 1

describe('the Frequency pricing body', () => {
  it('renders every section heading once', () => {
    const html = render()
    expect(count(html, 'Every feature, every plan.</h2>')).toBe(1)
    expect(count(html, 'Before you ask.</h2>')).toBe(1)
    expect(count(html, 'Member, Business or Collective.</h2>')).toBe(1)
    expect(count(html, '<table')).toBe(1)
  })

  it('compares a real Crew column: every tool, free Space limits, no selling (owner card 2026-12-11, LIVE-3601)', () => {
    const grid = pricingCompareGrid(input)
    const cell = (row: string, col: string) => {
      const r = grid.groups.flatMap((g) => g.rows).find((x) => x.key === row)!
      return r.cells[grid.columns.findIndex((c) => c.id === col)]!.text
    }
    for (const row of ['crm', 'reporting', 'space_full_website', 'team', 'program']) {
      expect(cell(row, 'crew'), row).toBe('Included')
      expect(cell(row, 'free'), row).toBe('Not included')
    }
    expect(cell('space_email_custom_identity', 'crew')).toBe('Not included')
    expect(cell('space_storefront', 'crew')).toBe(cell('space_storefront', 'free'))
    // Vera is included, fair use, on Crew (LIVE-3670), where the free column reads the member's daily allowance.
    expect(cell('vera', 'crew')).toBe('Included, fair use')
    expect(cell('vera', 'free')).toBe('10 messages a day')
    const html = render()
    expect(html).not.toMatch(/<th[^>]*>\s*Crew\s*<small>Free<\/small>/)
  })

  it('lists each question once', () => {
    const html = render()
    const qs = [...html.matchAll(/<summary>(.*?)<\/summary>/g)].map((m) => m[1])
    expect(qs.length).toBe(pricingFaq(input).length)
    expect(new Set(qs).size).toBe(qs.length)
  })

  it('crowns one plan, and opens on three cards with Crew behind a switch on Member (owner 2026-12-14)', () => {
    const html = render()
    expect(count(html, 'class="pb-flag"')).toBe(1)
    // Three ladder cards, the Crew card behind the Member card's switch, the verified Non Profit card behind its
    // switch, and the Network card below the fold.
    expect(count(html, 'pop pb-plan')).toBe(6)
    const plans = html.slice(html.indexOf('id="plans"'), html.indexOf('id="features"'))
    const names = [...plans.matchAll(/<h3>(.*?)<\/h3>/g)].map((m) => m[1])
    expect(names).toEqual(['Member', 'Crew', 'Business', 'Non Profit', 'Collective'])
    expect(html).toContain('data-np="off"')
    expect(plans).toContain('role="switch"')
    // The featured column of the matrix is the featured card.
    expect(count(html, 'c is-feat"')).toBe(1)
  })

  it('shows every step and its price at once, opens on Business, and routes the unsure', () => {
    const html = render()
    const plans = html.slice(html.indexOf('id="plans"'), html.indexOf('id="features"'))
    expect(plans).toContain('role="tablist"')
    expect(count(plans, 'role="tab"')).toBe(3)
    expect(count(plans, 'role="tabpanel"')).toBe(3)
    expect(plans).toContain('data-pick="business"')
    expect(plans).toMatch(/id="pl-tab-business"[^>]*aria-selected="true"/)
    const steps = [...plans.matchAll(/<b class="pl-name">(.*?)<\/b>/g)].map((m) => m[1])
    expect(steps).toEqual(['Member', 'Business', 'Collective'])
    // Every step's figure is the card's figure, read off the catalog.
    expect(plans).toContain('<strong>Free</strong>')
    expect(plans).toContain('<strong>$49</strong>')
    expect(plans).toContain('<strong>$99</strong>')
    for (const want of ['join a community', 'sell tickets or memberships', 'run several Spaces together'])
      expect(plans).toContain(`>${want}</button>`)
    // One Monthly / Yearly switch on the page, and no scroll-locked walk-through.
    expect(count(html, 'role="radiogroup"')).toBe(1)
    expect(html).not.toContain('id="path"')
    expect(html).not.toContain('pc-panel')
  })

  it('flips the Member card to Crew with a small switch, priced as a question, never a fee (owner 2026-12-14)', () => {
    const html = render()
    const plans = html.slice(html.indexOf('id="plans"'), html.indexOf('id="features"'))
    // The Crew scope wraps the whole ladder (owner 2026-12-16), so the Member step flips with the card.
    expect(plans).toContain('data-crew="off"')
    const panel = html.slice(html.indexOf('id="pl-panel-member"'), html.indexOf('id="pl-panel-business"'))
    expect(panel).toContain('data-crew-show="off"')
    expect(panel).toContain('data-crew-show="on"')
    expect(panel).toContain('Want to join Crew?')
    expect(panel).toContain('How much would you like to chip in?')
    // The Crew side names no monthly price.
    const crewSide = panel.slice(panel.indexOf('data-crew-show="on"'))
    expect(crewSide).not.toMatch(/\/mo</)
  })

  it('makes Crew loud on the Member step and sells it monthly on the page, never via /upgrade (owner 2026-12-16)', () => {
    const html = render()
    const step = html.slice(html.indexOf('id="pl-tab-member"'), html.indexOf('id="pl-tab-business"'))
    expect(step).toMatch(/data-crew-show="on"[^>]*>Join The Crew</)
    expect(step).toContain('<strong>Choose a price</strong>')
    expect(step).toContain('<strong>Free</strong>')
    const panel = html.slice(html.indexOf('id="pl-panel-member"'), html.indexOf('id="pl-panel-business"'))
    const crewSide = panel.slice(panel.indexOf('data-crew-show="on"'))
    // Crew is monthly only (owner 2026-12-16 22:55Z): no Once choice anywhere on the card.
    expect(crewSide).toContain('Join the Crew, $10 a month')
    expect(crewSide).not.toMatch(/>Once</)
    expect(crewSide).not.toContain('Once or monthly')
    expect(crewSide).not.toContain('href="/upgrade"')
  })

  it('never zeroes a section top (the eyebrow would sit on the fx seam)', () => {
    expect(render()).not.toContain('padding-top:0')
  })
})

describe('the motion graphics', () => {
  it('keeps one picture, Collective or Network, inside the Network section (the ladder picture went with LIVE-2951)', () => {
    const html = render()
    expect(count(html, 'class="pm-fig"')).toBe(0)
    expect(html).not.toContain('id="collective-or-network"')
    const network = html.slice(html.indexOf('id="network"'), html.indexOf('id="addons"'))
    expect(network).toContain('class="pm-split"')
    expect(network).toContain('href="/for/networks"')
    expect(html).not.toMatch(/class="btn[^"]*" href="\/spaces"/)
  })
  it('stops every animation for reduced motion, and keeps violet out', () => {
    const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{[^]*\.pm-float/)
    expect(css.slice(css.indexOf('THE PRICING MOTION GRAPHICS'))).not.toMatch(/5B3FD0|C4B8FF/i)
  })
})

describe('the add-ons', () => {
  const html = render()
  const rows = pricingAddOns(input)
  it('lists every extra with its catalog price', () => {
    // Two add-ons at most (owner ruling 2026-12-12, LIVE-3672); the Network's extras are their own list.
    expect(rows.paid.map((r) => r.key)).toEqual(['custom_domain', 'collective_space'])
    expect(rows.network.map((r) => r.key)).toEqual([
      'network_chapter',
      'network_package',
      'network_sites',
      'independent_network',
    ])
    expect(html).toContain('Custom domain')
    expect(html).toContain('$19')
    expect(html).toContain('$29')
    expect(html).toContain('$7,710')
    expect(html).toContain('$15 a site')
    expect(html).toContain('$5,000 once for setup')
  })
  it('says what comes with the plan, and the fee only on introductions', () => {
    expect(rows.included.map((r) => r.key)).toEqual(['vera', 'qr', 'boost', 'seats', 'tips'])
    expect(html).toContain('We only earn on a customer we introduce.')
    expect(html).toContain('0% on a customer Frequency introduces, plus card processing')
  })
})

describe('splitPrice', () => {
  it('splits the figure from its period, and keeps a lead word', () => {
    expect(splitPrice('$49/mo')).toEqual({ lead: undefined, amount: '$49', per: '/mo' })
    expect(splitPrice('from $4.99/mo')).toEqual({ lead: 'from', amount: '$4.99', per: '/mo' })
    expect(splitPrice('$1,490/yr')).toEqual({ lead: undefined, amount: '$1,490', per: '/yr' })
  })
  it('leaves a label with no figure whole', () => {
    expect(splitPrice('Free')).toEqual({ amount: 'Free' })
    expect(splitPrice('Set by the Space')).toEqual({ amount: 'Set by the Space' })
  })
})

describe('the pricing sheet', () => {
  const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
  it('sticks the matrix header under the bar by its named height', () => {
    expect(css).toMatch(/\.pb-mx thead th\{position:sticky;top:var\(--fq-site-nav-h/)
    expect(readFileSync('app/themes/frequency/site-shell.css', 'utf8')).toContain('--fq-site-nav-h')
  })
  it('clips pricing sections without making a scroll box (which would unstick the header)', () => {
    expect(css).toMatch(/\.pb-sec\{[^}]*overflow:clip/)
  })

  it('gives every paid plan a yearly price behind the Monthly / Yearly switch', () => {
    const html = render()
    // The page's one Monthly / Yearly switch (the walk-through's own switch went with it).
    expect(count(html, 'role="radiogroup"')).toBe(1)
    expect(html).toContain('aria-label="Billing period"')
    expect(html).toContain('data-period="month"')
    for (const o of spaceOfferings(input).filter((x) => x.monthlyCents > 0)) {
      expect(o.yearly, `${o.id} has no yearly price`).toBeTruthy()
    }
    expect(count(html, 'data-period-show="year"')).toBe(count(html, 'data-period-show="month"'))
  })
})

describe('the Founding Year on the cards (owner 2026-12-02)', () => {
  const html = renderToStaticMarkup(
    <FrequencyPricing
      members={memberOfferings(input)}
      spaces={spaceOfferings(input)}
      grid={pricingCompareGrid(input)}
      faq={pricingFaq(input)}
      yearlyNote="Yearly is two months free."
      addOns={pricingAddOns(input)}
      founding={{ seatsLeft: 147 }}
    />,
  )
  it('opens on Monthly with a yearly prompt, marks the beta price, and claims a Founder seat (owner 2026-12-03)', () => {
    // "Starts on monthly with prompts to save by paying yearly. I don't want to hit them with yearly sticker shock first."
    expect(html).toContain('data-period="month"')
    expect(html).not.toContain('data-period="year"')
    // Owner card 2026-12-17 ("Build the mock as shown", LIVE-4480, supersedes LIVE-4220 here): monthly first. Monthly
    // Business is a real choice again ($49 a month, first charge February 1), and the Founding Year reads as a price a
    // month, its total billed once.
    // Owner 2026-12-17 01:39Z ("single page checkout"): the Founding buttons open their checkout box on this page.
    expect(html).toMatch(/<button type="button" class="btn fq-iri-btn" aria-expanded="false" aria-controls="[^"]+">Start Business<\/button>/)
    expect(html).toMatch(/aria-expanded="false" aria-controls="[^"]+">Claim a Founding Year seat<\/button>/)
    expect(html).not.toContain('href="/pricing/founding/business?period=month"')
    expect(html).not.toContain('Start Business free')
    expect(html).toContain('$36.75')
    // Owner 2026-12-17 01:57Z ("full overhaul", LIVE-4483): one switch, no second Founding Year link under the button.
    expect(html).not.toContain('Or $36.75 a month with the Founding Year')
    expect(html).toContain('Simple pricing. Free to join.')
    expect(html).toContain('id="founding" aria-label="The Founding Year"')
    expect(html).toContain('href="/pricing/founding/business"')
    expect(html).not.toContain('href="/pricing/founding/collective"')
    expect(html).toContain('$441')
    // One paid name (owner card 2026-12-11, "One name: Founding Year").
    expect(html).not.toContain('Creator Beta offer')
    expect(html).not.toContain('Founding Business')
    // No seat counter (owner card 2026-12-11, "Founding Year only, rest below"); the setup call and the refund ride
    // the Founding Year (owner cards 2026-12-11).
    expect(html).not.toContain('147 of 150 Founder seats left')
    expect(html).toContain('A 15-minute setup call: we build it with you')
    expect(html).toContain('Full refund before')
    // The Founder price is a deal against the regular price, in plain sight (owner 2026-12-03, LIVE-3049).
    // Owner card 2026-12-16 (SCAN-1639): Collective sells the Founding Year in both periods like Business, so its
    // Monthly "$99 against $149/mo" deal and its "Start a Collective" free-builder button are gone.
    // Owner card 2026-12-17 (LIVE-4480): Collective's Year reads as $82.50 a month against its regular $149 a month.
    expect(html).toContain('<s><span class="sr-only">Regular price </span>$149/mo</s>')
    expect(html).not.toContain('Start a Collective')
    expect(html).toContain('$82.50')
    expect(html).toContain('Founding Year only. Billed $990 once. Save $798.')
    expect(html).toContain('Billed $441 once. Save $147.')
    // No separate Founding section of cards above the plans any more.
    expect(html).not.toContain('Business Founding Year</h3>')
    expect(count(html, 'data-period-show="year"')).toBe(count(html, 'data-period-show="month"'))
  })
})

describe('the page questions', () => {
  it('shows six, the front ones, in order', async () => {
    const { pricingFaqFront } = await import('@/app/(marketing)/pricing/pricing-faq')
    const qs = pricingFaqFront(input).map((f) => f.q)
    expect(qs.length).toBeLessThanOrEqual(6)
    expect(qs[0]).toBe('How does Frequency pricing work?')
    expect(qs).toContain('What does Crew get me?')
    expect(qs).not.toContain('What is the Vera AI add-on?')
  })
})
