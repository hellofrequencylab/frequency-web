import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { catalogConfigByKey, defaultCatalogConfig } from '@/lib/pricing/catalog-config'
import { PRICING_DEFAULTS } from '@/lib/pricing/settings'
import { memberOfferings, spaceFeatureGrid, spaceOfferings, type PricingGridInput } from '@/lib/pricing/pricing-grid'
import { pricingFaq } from '@/app/(marketing)/pricing/pricing-faq'
import { pricingAddOns } from '@/lib/pricing/pricing-addons'
import { calculatorModel, intentsForPicks } from './calculator-model'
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
      grid={spaceFeatureGrid(input)}
      faq={pricingFaq(input)}
      yearlyNote="Yearly is two months free."
      calculator={calculatorModel(memberOfferings(input), spaceOfferings(input), input.catalog, 'Yearly is two months free.')}
      addOns={pricingAddOns(input)}
    />,
  )
}

const count = (html: string, needle: string) => html.split(needle).length - 1

describe('the Frequency pricing body', () => {
  it('renders every section heading once', () => {
    const html = render()
    expect(count(html, 'Every feature, every plan.</h2>')).toBe(1)
    expect(count(html, 'Before you ask.</h2>')).toBe(1)
    expect(count(html, 'Crew, Business or Collective.</h2>')).toBe(1)
    expect(count(html, '<table')).toBe(1)
  })

  it('lists each question once', () => {
    const html = render()
    const qs = [...html.matchAll(/<summary>(.*?)<\/summary>/g)].map((m) => m[1])
    expect(qs.length).toBe(pricingFaq(input).length)
    expect(new Set(qs).size).toBe(qs.length)
  })

  it('crowns one plan, and opens on three cards: Crew, Business, Collective (owner 2026-12-02)', () => {
    const html = render()
    expect(count(html, 'class="pb-flag"')).toBe(1)
    // Three front cards, the verified Non Profit card behind its switch, and the Network card below the fold.
    expect(count(html, 'pop pb-plan')).toBe(5)
    const plans = html.slice(html.indexOf('id="plans"'), html.indexOf('id="features"'))
    const names = [...plans.matchAll(/<h3>(.*?)<\/h3>/g)].map((m) => m[1])
    expect(names).toEqual(['Crew', 'Business', 'Non Profit', 'Collective'])
    expect(html).toContain('data-np="off"')
    expect(plans).toContain('role="switch"')
    expect(plans).not.toContain('>Member</h3>')
    expect(plans).toContain('Join free, no card')
    // The featured column of the matrix is the featured card.
    expect(count(html, 'c is-feat"')).toBe(1)
  })

  it('never zeroes a section top (the eyebrow would sit on the fx seam)', () => {
    expect(render()).not.toContain('padding-top:0')
  })
})

describe('the motion graphics', () => {
  it('reads every figure off the catalog and links the right doors', () => {
    const html = render()
    expect(count(html, 'class="pm-fig"')).toBe(1)
    expect(html).toContain('$299 + $59 a chapter, 3 at the least, from $476')
    expect(html).toContain('$30,000 a year plus a $5,000 setup')
    expect(html).toContain('href="/spaces/new?plan=business"')
    expect(html).not.toMatch(/class="btn[^"]*" href="\/spaces"/)
    expect(html).toContain('mailto:')
  })
  it('stops every animation for reduced motion, and keeps violet out', () => {
    const css = readFileSync('app/themes/frequency/site-pages-b.css', 'utf8')
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{[^]*\.pm-float/)
    expect(css.slice(css.indexOf('THE PRICING MOTION GRAPHICS'))).not.toMatch(/5B3FD0|C4B8FF/i)
  })
})

describe('the scroll-through calculator', () => {
  const html = render()
  // Owner 2026-12-02 (LIVE-2754): no Free Space step; Crew is where your own Space starts, Business is recommended.
  it('walks six tiers and a picker, each with its own panel', () => {
    expect(html).toContain('id="path"')
    expect(count(html, 'pc-panel')).toBe(7)
    for (const tier of ['Visitor', 'Member', 'Crew', 'Business', 'Collective', 'Network', 'Your turn'])
      expect(html).toContain(`>${tier}</p>`)
    expect(html).not.toContain('>Free Space</p>')
    expect(html).toContain('/ 06 · Recommended')
  })
  it('sits under the plan cards and steps with Back and Next', () => {
    expect(html.indexOf('id="plans"')).toBeLessThan(html.indexOf('id="path"'))
    expect(html.indexOf('id="path"')).toBeLessThan(html.indexOf('id="collective-or-network"'))
    expect(html).toContain('aria-label="Previous step"')
    expect(html).toContain('aria-label="Next step"')
    expect(html).toContain('href="#path-end"')
    for (const act of ['Welcome', 'Become a Member', 'Join the Crew', 'Launch your Business', 'Create with the Collective', 'Expand your Network'])
      expect(html).toContain(`>${act}</p>`)
  })
  it('prices every step off the catalog, never the design file', () => {
    expect(html).toContain('<b>$49</b>')
    expect(html).toContain('<b>$99</b>')
    expect(html).toContain('<b>from $476</b><em>/mo, 3 chapters, then $59 each</em>')
    expect(html).not.toContain('$599')
    const calc = html.slice(html.indexOf('id="path"'), html.indexOf('</section>', html.indexOf('id="path"')))
    // The Crew floor is read off the catalog on the Crew step (Crew is a plan now, not an add-on row, LIVE-2754).
    expect(calc).toContain('$4.99')
    // "Beta pricing" is retired everywhere; the one name is "Founding" (owner 2026-12-02, LIVE-2754).
    expect(calc).not.toMatch(/beta/i)
    expect(html).not.toMatch(/beta pric/i)
    expect(calc).not.toContain('2 months free on yearly')
  })
  it('sends each button to a real door', () => {
    expect(html).toContain('href="/discover"')
    expect(html).toContain('href="/upgrade"')
    expect(html).toContain('href="/join"')
  })
  it('turns the picks into the goals Create a Space understands', () => {
    expect(intentsForPicks(['Classes', 'Circles', 'Retreats', 'Events'])).toBe('classes,community,events')
    expect(intentsForPicks([])).toBe('')
  })
})

describe('the add-ons', () => {
  const html = render()
  const rows = pricingAddOns(input)
  it('lists every extra with its catalog price', () => {
    expect(rows.paid.map((r) => r.key)).toEqual([
      'custom_domain',
      'vera_ai',
      'collective_space',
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
    expect(rows.included.map((r) => r.key)).toEqual(['qr', 'boost', 'seats', 'tips'])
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
    // The plans' switch, and the calculator's own Monthly / Yearly switch.
    expect(count(html, 'role="radiogroup"')).toBe(2)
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
      grid={spaceFeatureGrid(input)}
      faq={pricingFaq(input)}
      yearlyNote="Yearly is two months free."
      calculator={calculatorModel(memberOfferings(input), spaceOfferings(input), input.catalog, 'Yearly is two months free.')}
      addOns={pricingAddOns(input)}
      founding={{ seatsLeft: 147 }}
    />,
  )
  it('opens on Yearly and claims a Founder seat from the Business and Collective cards', () => {
    expect(html).toContain('data-period="year"')
    expect(html).toContain('href="/pricing/founding/business"')
    expect(html).toContain('href="/pricing/founding/collective"')
    expect(html).toContain('$441')
    expect(html).toContain('147 of 150 numbered Founder seats are left.')
    // No separate Founding section of cards above the plans any more.
    expect(html).not.toContain('Business Founding Year</h3>')
    expect(count(html, 'data-period-show="year"')).toBe(count(html, 'data-period-show="month"'))
  })
})

describe('the page questions', () => {
  it('shows eight, the front ones, in order', async () => {
    const { pricingFaqFront } = await import('@/app/(marketing)/pricing/pricing-faq')
    const qs = pricingFaqFront(input).map((f) => f.q)
    expect(qs.length).toBeLessThanOrEqual(8)
    expect(qs[0]).toBe('How does Frequency pricing work?')
    expect(qs).toContain('What does Crew get me?')
    expect(qs).not.toContain('What is the Vera AI add-on?')
  })
})
