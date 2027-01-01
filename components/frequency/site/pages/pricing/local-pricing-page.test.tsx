import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { FOUNDING_YEAR_PLAIN_LINE } from '@/lib/billing/founding-year'
import { listPricing } from '@/lib/apps/preview-pricing'
import { pricingFaqFront } from '@/app/(marketing)/pricing/pricing-faq'
import { catalogConfigByKey, resolveCatalogConfig } from '@/lib/pricing/catalog-config'
import { pricingAddOns } from '@/lib/pricing/pricing-addons'
import { memberOfferings, pricingCompareGrid, spaceOfferings } from '@/lib/pricing/pricing-grid'
import { PRICING_DEFAULTS } from '@/lib/pricing/settings'
import { trialNote } from '@/lib/pricing/display'
import { LocalPricing, localAnswers } from './local-pricing-page'

const input = listPricing({ values: PRICING_DEFAULTS, catalog: catalogConfigByKey(resolveCatalogConfig({})) })
const html = renderToStaticMarkup(
  <LocalPricing
    members={memberOfferings(input)}
    spaces={spaceOfferings(input)}
    grid={pricingCompareGrid(input)}
    faq={localAnswers(pricingFaqFront(input), 'from $4.99/mo')}
    domain={pricingAddOns(input).paid.find((r) => r.key === 'custom_domain') ?? null}
    trial={trialNote(input.values)}
    foundingYear
  />,
)
const { document } = new JSDOM(html).window
const text = document.body.textContent ?? ''

describe('the pricing page', () => {
  it('opens on the calculator, then the ladder', () => {
    const plans = document.querySelector('#plans')!, ladder = document.querySelector('.vl-list')!
    expect(plans.compareDocumentPosition(ladder) & 4).toBe(4)
    expect(document.querySelector('h1')?.textContent).toBe('Build your plan')
    expect(plans.querySelector('.vl-now')?.textContent).toContain(FOUNDING_YEAR_PLAIN_LINE)
    expect(text).not.toContain('Pricing preview')
    expect(text).not.toContain('Billing and access stay unchanged')
  })
  it('shows the whole ladder, lowest rung to highest', () => {
    const rungs = [...document.querySelectorAll('.vl-list>li')]
    expect(rungs.map((r) => r.querySelector('h3')?.textContent)).toEqual(['Member', 'Crew', 'One app', 'Business', 'Collective', 'Network'])
    expect(rungs.map((r) => r.querySelector('.vl-price strong')?.textContent)).toEqual([
      'Free', 'from $4.99/mo', 'from $12/mo', '$49 to $99/mo', '$149/mo', 'from $476/mo',
    ])
    expect(rungs[2].textContent).toContain('Not on sale yet')
    expect(rungs[1].querySelector('a')?.getAttribute('href')).toBe('/upgrade')
    for (const r of rungs) expect(r.querySelector('.vl-up')?.textContent?.length).toBeGreaterThan(20)
  })
  it('keeps the facts, the feature table and the questions', () => {
    const facts = [...document.querySelectorAll('.vl-facts h3')].map((h) => h.textContent)
    expect(facts).toEqual(['Non Profit', 'Your own domain', 'Try it first', 'Finder’s fee'])
    expect(text).toContain('14-day free trial')
    expect(document.querySelectorAll('#features table tbody tr').length).toBeGreaterThan(20)
    expect(document.querySelectorAll('#questions details').length).toBeGreaterThanOrEqual(5)
  })
  it('quotes one Collective price and none of the retired ones', () => {
    expect(document.querySelector('.pb-mx thead')?.textContent).toContain('$149/mo')
    expect(document.querySelector('#questions')?.textContent).not.toContain('Three cards')
    for (const gone of ['$175', 'Annual Beta', 'Collective is $99', 'group reports']) expect(text).not.toContain(gone)
  })
  it('has one main heading and states the prepaid year terms before the offer link', () => {
    expect(document.querySelectorAll('h1')).toHaveLength(1)
    const offer = document.querySelector('#plans .vl-now')!
    expect(offer.textContent).toContain('$441')
    expect(offer.textContent).toMatch(/full refund/i)
    expect(offer.querySelector('a')?.getAttribute('href')).toBe('/pricing/founding/business')
    expect(text).toContain('The Founding Year is paid today.')
    expect(text).not.toContain('These prices start February 1, 2027.')
  })
})
