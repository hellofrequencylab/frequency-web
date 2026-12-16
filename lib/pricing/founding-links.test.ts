import { describe, expect, it } from 'vitest'
import { foundingStartHref, resolveFoundingStart } from './founding-links'

describe('Founding Year buttons (LIVE-2645)', () => {
  it('always link to the redirect route', () => {
    expect(foundingStartHref('business')).toBe('/pricing/founding/business')
    expect(foundingStartHref('collective')).toBe('/pricing/founding/collective')
    // The monthly Founding Business uses the same door, opening on Monthly (LIVE-2952).
    expect(foundingStartHref('business', 'month')).toBe('/pricing/founding/business?period=month')
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['my-space'] }, 'month')).toBe('/spaces/my-space/settings/billing?plan=business&period=month')
  })

  it('send a visitor to pay first, then set up (LIVE-4210)', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: [] })).toBe('/founding/business')
  })

  it('send a member with no Space to pay first, then set up (LIVE-4210)', () => {
    expect(resolveFoundingStart('collective', { signedIn: true, spaceSlugs: [] })).toBe('/founding/collective')
  })

  it('send an owner to their plan page, and someone with several to pick one', () => {
    // LIVE-2754: the plan page opens on the named plan's Yearly, where the Founding price is.
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['studio'] })).toBe('/spaces/studio/settings/billing?plan=business&period=year')
    expect(resolveFoundingStart('collective', { signedIn: true, spaceSlugs: ['studio'] })).toBe('/spaces/studio/settings/billing?plan=collective&period=year')
    // SCAN-1638: the pick list carries the plan page, so the claim is not lost one click later.
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['a', 'b'] })).toBe(
      `/spaces/operating?then=${encodeURIComponent('/settings/billing?plan=business&period=year')}`,
    )
  })

  it('keep Monthly for a signed-out Founding Business claim (funnel check 2026-12-03)', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: [] }, 'month')).toBe('/founding/business?period=month')
  })

  it('ignore Space slugs on a signed-out read', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: ['studio'] })).toBe('/founding/business')
  })
})
