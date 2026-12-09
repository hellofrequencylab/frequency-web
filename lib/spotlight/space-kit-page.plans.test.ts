import { describe, expect, it } from 'vitest'
import { overlaySpaceOnKit, spaceFactsFromGrid } from './space-kit-page'
import { servicesKitSpotlightContent } from './services-kit-content'

const base = { slug: 'dan', name: 'Dan', tagline: 'Alchemy' }

describe('the Plans door on a Space Spotlight (LIVE-3348)', () => {
  const kit = () => servicesKitSpotlightContent('services', { sample: false })
  it('is dropped while the Space has no plans, so a stranger never opens an empty memberships page', () => {
    const c = overlaySpaceOnKit(kit(), { ...spaceFactsFromGrid(base, {}), has: { book: true, memberships: false } })
    expect(c.doors.map((d) => d.href)).not.toContain('/spaces/dan/memberships')
  })
  it('stays once the Space publishes a plan', () => {
    const c = overlaySpaceOnKit(kit(), { ...spaceFactsFromGrid(base, {}), has: { book: true, memberships: true } })
    expect(c.doors.map((d) => d.href)).toContain('/spaces/dan/memberships')
  })
})
