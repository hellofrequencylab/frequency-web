// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildPricingBox, tierForSpacePlan, PRICING_TIER_KEYS, type PricingPersonalContext, type PricingSpaceContext } from '@/lib/pricing/member-pricing'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import { PLACEHOLDER_METER_LIMITS } from '@/lib/pricing/meter-limits'
import { PWYW_CONFIG_DEFAULT } from '@/lib/pricing/catalog-config'
import { NETWORK_TAKE_RATE_DEFAULT, yearlyFromMonthly } from '@/lib/billing/pricing-keys'

// The member pricing box (design_handoff_member_pricing): the ladder, the panel, the comparison, and the
// invariants the retired Crew picker and beta toggle carried: an amount under the floor is refused with the
// floor named, a refused beta toggle says why, and a Space that already pays changes plan in the portal and
// never through a second checkout.

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  startSpaceLoadoutCheckout: vi.fn(),
  settleSpaceLoadoutAction: vi.fn(),
  quoteSpacePlanChangeAction: vi.fn(),
  applySpacePlanChangeAction: vi.fn(),
  startMembershipCheckout: vi.fn(),
  settleMembershipCheckoutAction: vi.fn(),
  toggleMembership: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}))
vi.mock('@/app/(main)/spaces/[slug]/settings/billing/actions', () => ({
  startSpaceLoadoutCheckout: mocks.startSpaceLoadoutCheckout,
  settleSpaceLoadoutAction: mocks.settleSpaceLoadoutAction,
  quoteSpacePlanChangeAction: mocks.quoteSpacePlanChangeAction,
  applySpacePlanChangeAction: mocks.applySpacePlanChangeAction,
}))
vi.mock('@/app/(main)/upgrade/actions', () => ({
  startMembershipCheckout: mocks.startMembershipCheckout,
  settleMembershipCheckoutAction: mocks.settleMembershipCheckoutAction,
  toggleMembership: mocks.toggleMembership,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }))
vi.mock('@/components/billing/checkout-panel', () => ({ default: () => <div data-checkout-panel /> }))
vi.mock('@/lib/billing/stripe-browser', () => ({ warmStripeBrowser: () => {} }))

const { MemberPricingBox } = await import('./member-pricing-box')

const data = buildPricingBox({ crew: PWYW_CONFIG_DEFAULT, trialDays: 14, takeRate: NETWORK_TAKE_RATE_DEFAULT })
const allSell = { business: true, collective: true, network: true, nonprofit: true, nonprofit_collective: true }
const freeSpace: PricingSpaceContext = { slug: 'hub', name: 'Hub', plan: 'free', canBuy: true, paid: false, verified: false, inherited: false, sellable: allSell }
const member: PricingPersonalContext = { tier: 'member', crewSellable: true, betaOpen: false }

let container: HTMLDivElement | null = null
let root: Root | null = null

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset())
  window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  class IO {
    constructor(_callback: IntersectionObserverCallback, _options?: IntersectionObserverInit) {}
    observe() {}
    disconnect() {}
  }
  ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = IO
})
afterEach(() => {
  if (root) act(() => root!.unmount())
  if (container) container.remove()
  root = null
  container = null
})

function mount(props: Partial<Parameters<typeof MemberPricingBox>[0]> = {}) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root!.render(<MemberPricingBox data={data} focus="space" personal={member} space={freeSpace} {...props} />))
  return container
}
const tab = (el: HTMLElement, name: string) => [...el.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.includes(name)) as HTMLElement
const click = (node: Element) => act(() => (node as HTMLElement).click())
const cta = (el: HTMLElement) => el.querySelector('.pbx-foot .pbx-cta') as HTMLButtonElement

describe('the member pricing box', () => {
  // Owner 2026-12-02 (LIVE-2754): the box opens on the three plans, Crew, Business and Collective. Joining free
  // is a line, Network is one click down, and there is no Member or free Space rung.
  it('draws the three plans and opens a free Space on Business, with the catalog price', () => {
    const el = mount()
    expect([...el.querySelectorAll('[role="tab"]')].map((t) => t.querySelector('.pbx-name')?.textContent)).toEqual(['Crew', 'Business', 'Collective'])
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Business')
    expect(el.querySelector('.pbx-price')?.textContent).toContain('$49')
    expect(el.querySelector('.pbx-step')?.textContent).toBe('2 of 3')
    expect(el.querySelector('.pbx-foot2')?.textContent).toContain('Joining Frequency is free')
  })

  it('keeps Network one click down', () => {
    const el = mount()
    const see = [...el.querySelectorAll('.pbx-foot2 button')].find((b) => b.textContent?.includes('Network')) as HTMLElement
    expect(see).toBeTruthy()
    click(see)
    expect([...el.querySelectorAll('[role="tab"]')]).toHaveLength(4)
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Network')
  })

  it('opens on the plan and period a link names, so a Founding Year button lands on Yearly', () => {
    const el = mount({ initialPlan: 'collective', initialPeriod: 'year' })
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Collective')
    expect(el.querySelectorAll('.pbx-period button')[1]?.getAttribute('aria-checked')).toBe('true')
  })

  it('ignores a plan it does not know', () => {
    const el = mount({ initialPlan: 'nonsense' })
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Business')
    expect(el.querySelectorAll('.pbx-period button')[0]?.getAttribute('aria-checked')).toBe('true')
  })

  it('moves to another rung and shows its price, the yearly figure and the list anchor', () => {
    const el = mount()
    click(tab(el, 'Collective'))
    expect(el.querySelector('.pbx-price b')?.textContent).toBe('$99')
    expect(el.querySelector('.pbx-price s')?.textContent).toBe('$149')
    click(el.querySelectorAll('.pbx-period button')[1] as Element)
    expect(el.querySelector('.pbx-price b')?.textContent).toBe('$990')
  })

  it('steps with the arrow keys while the ladder has focus', () => {
    const el = mount()
    const ladder = el.querySelector('.pbx-ladder') as HTMLElement
    act(() => {
      ladder.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Collective')
  })

  it('opens an on-page Space checkout for a free Space and states the trial', async () => {
    mocks.startSpaceLoadoutCheckout.mockResolvedValue({ data: { clientSecret: 'cs_1', sessionId: 'sess_1' } })
    const el = mount()
    await act(async () => cta(el).click())
    expect(mocks.startSpaceLoadoutCheckout).toHaveBeenCalledWith('hub', { plan: 'business', interval: 'month', networkPackage: false })
    expect(el.querySelector('.pbx-co')?.textContent).toContain('Free for 14 days, then $49/mo')
    expect(el.querySelector('[data-checkout-panel]')).not.toBeNull()
  })

  // LIVE-3251: a paying Space switches on its own subscription, quoted first and applied only on confirm.
  it('quotes and confirms a paying Space switch on the page, never a second checkout', async () => {
    mocks.quoteSpacePlanChangeAction.mockResolvedValue({ data: { dueNowCents: 4250, recurringCents: 9900, interval: 'month', direction: 'upgrade' } })
    mocks.applySpacePlanChangeAction.mockResolvedValue({ data: { dueNowCents: 0, recurringCents: 9900, interval: 'month', direction: 'upgrade' } })
    const el = mount({ space: { ...freeSpace, plan: 'business', paid: true, interval: 'month' } })
    click(tab(el, 'Collective'))
    expect(cta(el).textContent).toBe('Upgrade to Collective')
    await act(async () => cta(el).click())
    expect(mocks.quoteSpacePlanChangeAction).toHaveBeenCalledWith('hub', { plan: 'collective', interval: 'month' })
    expect(mocks.applySpacePlanChangeAction).not.toHaveBeenCalled()
    expect(el.querySelector('.pbx-co')?.textContent).toContain('$42.50')
    const go = el.querySelector('.pbx-co .pbx-cta') as HTMLButtonElement
    await act(async () => go.click())
    expect(mocks.applySpacePlanChangeAction).toHaveBeenCalledWith('hub', { plan: 'collective', interval: 'month' })
    expect(mocks.startSpaceLoadoutCheckout).not.toHaveBeenCalled()
  })

  it('offers a paying monthly Space its own plan yearly', async () => {
    const el = mount({ space: { ...freeSpace, plan: 'business', paid: true, interval: 'month' } })
    click(tab(el, 'Business'))
    expect(cta(el).textContent).toBe('Your current plan')
    click(el.querySelectorAll('.pbx-period button')[1] as Element)
    expect(cta(el).textContent).toBe('Switch to yearly')
  })

  // Owner 2026-12-16 "this is monthly only" (LIVE-4363): Yearly prices the plans, never Crew.
  it('keeps Crew a monthly amount when Yearly is picked', async () => {
    const el = mount({ focus: 'personal', space: null })
    click(el.querySelectorAll('.pbx-period button')[1] as Element)
    await act(async () => cta(el).click())
    const go = el.querySelector('.pbx-co .pbx-cta') as HTMLButtonElement
    expect(go.textContent).toContain(`$${PWYW_CONFIG_DEFAULT.suggestedCents / 100}/mo`)
    expect(go.textContent).not.toContain('/yr')
    expect(go.textContent).not.toContain(`$${yearlyFromMonthly(PWYW_CONFIG_DEFAULT.suggestedCents) / 100}`)
  })

  it('refuses a Crew amount under the floor and names the floor', async () => {
    const el = mount({ focus: 'personal', space: null })
    click(tab(el, 'Crew'))
    await act(async () => cta(el).click())
    const input = el.querySelector('.pbx-co input') as HTMLInputElement
    expect(input).not.toBeNull()
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      set.call(input, '1')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const go = el.querySelector('.pbx-co .pbx-cta') as HTMLButtonElement
    expect(go.disabled).toBe(true)
    expect(go.textContent).toContain('$4.99')
  })

  it('shows the beta toggle error when the server refuses it', async () => {
    mocks.toggleMembership.mockResolvedValue({ error: 'Manage your membership in billing.' })
    const el = mount({ focus: 'personal', space: null, personal: { tier: 'member', crewSellable: false, betaOpen: true } })
    click(tab(el, 'Crew'))
    await act(async () => cta(el).click())
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('Manage your membership in billing.')
  })

  it('points a member with no Space at opening one', () => {
    const el = mount({ focus: 'personal', space: null })
    click(tab(el, 'Business'))
    expect(cta(el).textContent).toContain('Open a Space')
  })
})

describe('the pricing box data', () => {

  // The member pricing box's data: every figure is READ from the catalog, the rung order is the canon, and the
  // facts the design handoff got wrong stay corrected (a free Space has no funnel, Crew presets are the catalog's,
  // the fee is the operator's number, Non Profit Collective is its own price).

  const box = buildPricingBox({
    crew: PWYW_CONFIG_DEFAULT,
    trialDays: 14,
    takeRate: NETWORK_TAKE_RATE_DEFAULT,
    now: new Date('2026-10-23T00:00:00Z'),
  })
  const by = (key: string) => box.tiers.find((t) => t.key === key)!

  describe('buildPricingBox', () => {
    it('has the four rungs in ladder order, five features each', () => {
      expect(box.tiers.map((t) => t.key)).toEqual([...PRICING_TIER_KEYS])
      expect([...PRICING_TIER_KEYS]).toEqual(['crew', 'business', 'collective', 'network'])
      for (const t of box.tiers) expect(t.features).toHaveLength(5)
    })

    it('reads prices from the catalog: Business $49, Collective $99 under a $149 list, Network from $476', () => {
      expect(by('business').monthlyCents).toBe(4900)
      // Before February 1, 2027 Business yearly is the Founding Year (LIVE-2541): $441 under the $490 list.
      expect(by('business').yearlyCents).toBe(44100)
      expect(by('business').listYearlyCents).toBe(49000)
      expect(by('business').nonprofitMonthlyCents).toBe(3900)
      expect(by('collective').monthlyCents).toBe(9900)
      expect(by('collective').listMonthlyCents).toBe(14900)
      expect(by('collective').nonprofitMonthlyCents).toBe(11900)
      expect(by('network').monthlyCents).toBe(NETWORK_PLAN.baseCents + 3 * NETWORK_PLAN.chapterCents)
      expect(by('network').monthlyCents).toBe(47600)
      expect(by('network').nonprofitMonthlyCents).toBe(38000)
      expect(by('network').from).toBe(true)
    })

    it('sells the Founding Year on Business and Collective yearly until the paid year starts, then the catalog yearly (LIVE-2541)', () => {
      expect(by('business').foundingYear).toEqual({ cents: 44100 })
      expect(by('collective').foundingYear).toEqual({ cents: 99000 })
      expect(by('collective').yearlyCents).toBe(99000)
      expect(by('business').note.year).toContain('February 1, 2027 to January 31, 2028')
      expect(by('network').foundingYear ?? null).toBeNull()
      const after = buildPricingBox({ crew: PWYW_CONFIG_DEFAULT, trialDays: 14, takeRate: NETWORK_TAKE_RATE_DEFAULT, now: new Date('2027-02-01T08:00:00Z') })
      const biz = after.tiers.find((t) => t.key === 'business')!
      expect(biz.yearlyCents).toBe(49000)
      expect(biz.foundingYear ?? null).toBeNull()
      // LIVE-2542: once the 150 Founder seats are gone, yearly is the catalog yearly again.
      const full = buildPricingBox({ crew: PWYW_CONFIG_DEFAULT, trialDays: 14, takeRate: NETWORK_TAKE_RATE_DEFAULT, now: new Date('2026-12-01T00:00:00Z'), founderSeatsLeft: 0 })
      expect(full.tiers.find((t) => t.key === 'business')!.yearlyCents).toBe(49000)
      expect(full.tiers.find((t) => t.key === 'collective')!.foundingYear ?? null).toBeNull()
    })

    it('gives Crew no single price and carries the catalog amounts', () => {
      expect(by('crew').pwyw).toBe(true)
      expect(by('crew').monthlyCents).toBeNull()
      expect(box.crew.presetCents).toEqual([500, 1000, 2500])
      expect(box.crew.minCents).toBe(499)
    })

    it('states allowances from the meter map, not from typed copy', () => {
      const qr = PLACEHOLDER_METER_LIMITS.space_qr!
      expect(by('business').features.join(' ')).toContain(`${qr.business} editable QR codes`)
      expect(by('collective').features.join(' ')).toContain(`${qr.collective} editable QR codes`)
    })

    it('does not promise a funnel on Crew, which runs at the free Space sizes (the free limit is 0)', () => {
      expect(PLACEHOLDER_METER_LIMITS.space_funnels!.free).toBe(0)
      expect(by('crew').features.join(' ')).not.toMatch(/funnel/i)
    })

    it('frames Crew as backing the work: a Crew mark, donations and tips, no Space tools, no selling (LIVE-3813)', () => {
      const crew = by('crew').features.join(' ')
      expect(crew).toContain('A Crew mark on your profile')
      expect(crew).toContain('Donations and tips')
      expect(crew).not.toMatch(/leadership tool|CRM, email/)
      const sells = box.comparison.find((r) => r.label === 'Tickets, memberships, shop')!
      expect(sells.cells[0]).toBe('–')
      expect(`${by('collective').note.month} ${by('collective').note.year}`).not.toMatch(/beta/i)
      expect(box.yearlyTag).toBe('2 months free')
    })

    it('prints the operator network fee per rung and never says 0% without card processing', () => {
      const fee = box.comparison.find((r) => r.label === 'Finder’s fee, once per customer we introduce')!
      expect(fee.cells.slice(1)).toEqual(['10%, up to $20', '10%, up to $20', '10%, up to $20']) // one finder's fee, capped (ADR-1978)
      for (const t of box.tiers) for (const f of t.features) if (/\b0%|no fee/i.test(f)) expect(f).toMatch(/card processing/i)
      expect(by('crew').features.join(' ')).toContain('plus card processing')
    })

    it('uses no em dashes in any line', () => {
      const lines = [...box.tiers.flatMap((t) => [t.fit, ...t.features, t.note.month, t.note.year]), ...box.comparison.flatMap((r) => [r.label, ...r.cells])]
      for (const l of lines) expect(l).not.toContain('—')
    })

    it('has one comparison cell per rung in every row', () => {
      for (const row of box.comparison) expect(row.cells).toHaveLength(PRICING_TIER_KEYS.length)
    })

    it('distinguishes personal Crew chat from paid Space coverage', () => {
      const vera = box.comparison.find(row => row.label === 'Vera AI (fair use)')
      expect(vera?.cells).toEqual(['Personal', 'Space', 'Space', 'Space'])
      expect(box.tiers[0].features.join(' ')).toContain('Personal Vera chat')
    })

    it('maps a Space plan label to its rung', () => {
      expect(tierForSpacePlan('free')).toBeNull()
      expect(tierForSpacePlan('nonprofit')).toBe('business')
      expect(tierForSpacePlan('nonprofit_collective')).toBe('collective')
      expect(tierForSpacePlan('network')).toBe('network')
      expect(tierForSpacePlan(null)).toBeNull()
    })
  })

})
