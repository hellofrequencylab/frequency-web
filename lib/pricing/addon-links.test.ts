import { describe, expect, it, vi } from 'vitest'
import { addOnHref, addOnLabel, resolveAddOn } from './addon-links'
import { catalogConfigByKey, defaultCatalogConfig } from './catalog-config'
import { pricingAddOns } from './pricing-addons'
import { PRICING_DEFAULTS } from './settings'

describe('add-on links', () => {
  it('sends a signed-out visitor to sign-up and back through the route', () => {
    expect(resolveAddOn('network_chapter', { signedIn: false, spaceSlugs: [] })).toBe(
      `/sign-in?next=${encodeURIComponent('/pricing/add/network_chapter')}`,
    )
  })
  it('sends someone with no Space to buy the plan the add-on rides on, never a bare sign-in page (SCAN-1641)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-16T12:00:00Z'))
    expect(resolveAddOn('custom_domain', { signedIn: true, spaceSlugs: [] })).toBe('/founding/business')
    expect(resolveAddOn('custom_domain', { signedIn: false, spaceSlugs: [] })).toBe('/founding/business')
    expect(resolveAddOn('collective_space', { signedIn: false, spaceSlugs: [] })).toBe('/founding/collective')
    // After the Founding Year closes, the builder on that plan.
    vi.setSystemTime(new Date('2027-03-01T12:00:00Z'))
    expect(resolveAddOn('custom_domain', { signedIn: false, spaceSlugs: [] })).toBe('/spaces/new?plan=business')
    vi.useRealTimers()
  })
  it('sends a Network to its checkout, and anyone with no Space to the setup call (SCAN-1641)', () => {
    expect(addOnHref('network')).toBe('/pricing/add/network')
    expect(resolveAddOn('network', { signedIn: false, spaceSlugs: [] })).toBe('/walkthrough?length=30')
    expect(resolveAddOn('network', { signedIn: true, spaceSlugs: ['hof'] })).toBe('/spaces/hof/settings/billing?plan=network')
    expect(resolveAddOn('network_sites', { signedIn: true, spaceSlugs: [] })).toBe('/walkthrough?length=30')
  })
  it('lands on the page inside the one Space they run', () => {
    expect(resolveAddOn('network_sites', { signedIn: true, spaceSlugs: ['hof'] })).toBe('/spaces/hof/settings/websites')
    expect(resolveAddOn('custom_domain', { signedIn: true, spaceSlugs: ['hof'] })).toBe('/spaces/hof/manage/layout')
  })
  it('asks which Space when they run several', () => {
    expect(resolveAddOn('custom_domain', { signedIn: true, spaceSlugs: ['a', 'b'] })).toBe(
      `/spaces/operating?then=${encodeURIComponent('/manage/layout')}`,
    )
    expect(resolveAddOn('collective_space', { signedIn: true, spaceSlugs: ['a', 'b'] })).toBe(
      `/spaces/operating?then=${encodeURIComponent('/settings/billing?addon=collective_space')}`,
    )
  })
  it('sends Get verified to verification inside the Space, and to the builder with no Space (SCAN-1640)', () => {
    expect(addOnHref('nonprofit')).toBe('/pricing/add/nonprofit')
    expect(resolveAddOn('nonprofit', { signedIn: true, spaceSlugs: ['hof'] })).toBe('/spaces/hof/settings/billing/verify')
    expect(resolveAddOn('nonprofit', { signedIn: true, spaceSlugs: [] })).toBe('/spaces/new?plan=nonprofit')
    expect(resolveAddOn('nonprofit', { signedIn: false, spaceSlugs: [] })).toBe('/spaces/new?plan=nonprofit')
  })
  it('sends Crew to the upgrade page and the Independent Network to email', () => {
    expect(resolveAddOn('crew', { signedIn: true, spaceSlugs: [] })).toBe('/upgrade')
    expect(addOnHref('independent_network')).toMatch(/^mailto:/)
  })
  it('gives every paid add-on a button', () => {
    const { paid } = pricingAddOns({ values: PRICING_DEFAULTS, catalog: catalogConfigByKey(defaultCatalogConfig()) })
    for (const row of paid) expect(addOnLabel(row.key), row.key).not.toBeNull()
  })
})
