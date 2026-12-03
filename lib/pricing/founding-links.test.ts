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

  it('send a visitor straight to start a Space with the plan named, no sign-in wall first', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: [] })).toBe('/spaces/new?plan=business&period=year')
  })

  it('send a member with no Space to start one', () => {
    expect(resolveFoundingStart('collective', { signedIn: true, spaceSlugs: [] })).toBe('/spaces/new?plan=collective&period=year')
  })

  it('send an owner to their plan page, and someone with several to pick one', () => {
    // LIVE-2754: the plan page opens on the named plan's Yearly, where the Founding price is.
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['studio'] })).toBe('/spaces/studio/settings/billing?plan=business&period=year')
    expect(resolveFoundingStart('collective', { signedIn: true, spaceSlugs: ['studio'] })).toBe('/spaces/studio/settings/billing?plan=collective&period=year')
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['a', 'b'] })).toBe('/spaces/operating')
  })

  it('keep Monthly for a signed-out Founding Business claim (funnel check 2026-12-03)', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: [] }, 'month')).toBe('/spaces/new?plan=business&period=month')
  })

  it('ignore Space slugs on a signed-out read', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: ['studio'] })).toBe('/spaces/new?plan=business&period=year')
  })
})
