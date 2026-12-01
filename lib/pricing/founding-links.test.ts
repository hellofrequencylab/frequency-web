import { describe, expect, it } from 'vitest'
import { foundingStartHref, resolveFoundingStart } from './founding-links'

describe('Founding Year buttons (LIVE-2645)', () => {
  it('always link to the redirect route', () => {
    expect(foundingStartHref('business')).toBe('/pricing/founding/business')
    expect(foundingStartHref('collective')).toBe('/pricing/founding/collective')
  })

  it('send a visitor straight to start a Space with the plan named, no sign-in wall first', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: [] })).toBe('/spaces/new?plan=business')
  })

  it('send a member with no Space to start one', () => {
    expect(resolveFoundingStart('collective', { signedIn: true, spaceSlugs: [] })).toBe('/spaces/new?plan=collective')
  })

  it('send an owner to their plan page, and someone with several to pick one', () => {
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['studio'] })).toBe('/spaces/studio/settings/billing')
    expect(resolveFoundingStart('business', { signedIn: true, spaceSlugs: ['a', 'b'] })).toBe('/spaces/operating')
  })

  it('ignore Space slugs on a signed-out read', () => {
    expect(resolveFoundingStart('business', { signedIn: false, spaceSlugs: ['studio'] })).toBe('/spaces/new?plan=business')
  })
})
