import { describe, expect, it } from 'vitest'
import { inheritFromNetwork } from '@/lib/sites/network-inheritance'
import type { Space } from '@/lib/spaces/types'
import { centralAdminReachesChapter, isNetworkChapter } from './network-tools'
import { sharedMembershipScope } from './shared-membership'

const parent = { id: 'n', plan: 'network', owner_profile_id: 'owner', parent_id: null, type: 'business', status: 'active' }
const north = { ...parent, id: 'north', parent_id: 'n', plan: 'free' }
const south = { ...north, id: 'south' }
describe('two chapters under one Network', () => {
  it('keeps a local override when the parent changes and updates the sibling that inherits it', () => {
    const own = { id: 'north', preferences: { siteFooter: { blurb: 'North only' } } } as Space
    const inherited = { id: 'south', preferences: {} } as Space
    for (const blurb of ['Original', 'Updated']) {
      const base = { id: 'n', preferences: { siteFooter: { blurb } } } as Space
      expect(inheritFromNetwork(own, base).preferences).toMatchObject({ siteFooter: { blurb: 'North only' } })
      expect(inheritFromNetwork(inherited, base).preferences).toMatchObject({ siteFooter: { blurb } })
    }
    expect(inherited.preferences).toEqual({})
  })
  it('a local leader gets no Network reach into the sibling, and central access ends at detachment', () => {
    expect(isNetworkChapter(north, parent)).toBe(true)
    expect(isNetworkChapter(south, north)).toBe(false)
    const parentMembership = { role: 'admin', status: 'active' }
    expect(centralAdminReachesChapter({ parent, chapter: south, named: false, parentMembership })).toBe(false)
    expect(centralAdminReachesChapter({ parent, chapter: south, named: true, parentMembership })).toBe(true)
    expect(centralAdminReachesChapter({ parent, chapter: { ...south, parent_id: null }, named: true, parentMembership })).toBe(false)
  })
  it('an independent partner never inherits a Collective membership by calendar association', () => {
    const hub = { ...parent, plan: 'collective' }
    const relation = {
      childOwnerId: 'partner', parentOwnerId: 'owner', childType: 'business', childStatus: 'active',
      parentType: 'business', parentParentId: null,
    }
    expect(sharedMembershipScope({ parentId: null }, hub, relation)).toBe(false)
    expect(sharedMembershipScope({ parentId: hub.id }, hub, relation)).toBe(false)
    expect(sharedMembershipScope({ parentId: hub.id }, hub, { ...relation, childOwnerId: 'owner' })).toBe(true)
  })
})
