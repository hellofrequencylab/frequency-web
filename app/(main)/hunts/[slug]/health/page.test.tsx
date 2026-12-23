// Route health as the organiser reads it: a closed stop, and the reward it puts out of reach, said
// before any player finishes. Denied and unavailable states are proven beside it.
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  profileId: 'organiser' as string | null,
  allowed: true,
  facts: null as unknown,
  on: true,
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => mocks.profileId }))
vi.mock('@/lib/hunts/flags', () => ({ huntSwitchOn: () => mocks.on }))
vi.mock('@/lib/hunts/merchant-report-store', () => ({ huntBySlug: async (slug: string) => (slug === 'sample-trail' ? { id: 'hunt-1' } : null) }))
vi.mock('@/lib/hunts/store', () => ({ authorizeHuntAction: async () => (mocks.allowed ? { id: 'hunt-1' } : null) }))
vi.mock('@/lib/hunts/route-health-store', () => ({ loadRouteFacts: async () => { if (mocks.facts === 'down') throw new Error('down'); return mocks.facts } }))
vi.mock('@/components/templates', () => ({ FocusTemplate: ({ children, back }: { children: ReactNode; back: { href: string } }) => <main data-back={back.href}>{children}</main> }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(to) },
}))

import HuntRouteHealthPage from './page'

const SHOP = 'space-shop'
const facts = (shopStatus: 'accepted' | 'suspended') => ({
  hunt: { status: 'live', ownerSpaceId: 'space-studio', currentVersionId: 'v1' },
  partners: [{ huntId: 'hunt-1', spaceId: SHOP, status: shopStatus, effectiveAt: '2026-11-01T00:00:00Z', revokedAt: shopStatus === 'suspended' ? '2026-11-15T00:00:00Z' : null, permittedRoles: ['operator'] }],
  missions: [{ missionKey: 'stop-1', title: 'Sample Studio' }, { missionKey: 'stop-2', title: 'Sample Print Shop' }],
  versionRuns: [], runs: [], progress: [], claims: [], grants: [],
  bindings: [
    { versionId: 'v1', missionKey: 'stop-1', placementId: 'p1', venueSpaceId: 'space-studio' },
    { versionId: 'v1', missionKey: 'stop-2', placementId: 'p2', venueSpaceId: SHOP },
  ],
  placements: [{ id: 'p1', medium: 'qr', revokedAt: null, healthStatus: 'ok' }, { id: 'p2', medium: 'qr', revokedAt: null, healthStatus: 'ok' }],
  outbox: { pending: 0, leased: 0, done: 0, dead: 0 },
  venueNames: { 'space-studio': 'Sample Studio', [SHOP]: 'Sample Print Shop' },
  rewards: [], rewardNeeds: [{ title: 'Finisher stamp', missions: null }, { title: 'Print Shop poster', missions: ['stop-2'] }],
  finale: null,
})
const render = async (slug = 'sample-trail') => renderToStaticMarkup(await HuntRouteHealthPage({ params: Promise.resolve({ slug }) }))

beforeEach(() => {
  mocks.profileId = 'organiser'
  mocks.allowed = true
  mocks.on = true
  mocks.facts = facts('suspended')
})

describe('route health when the organiser ended a partner', () => {
  it('names the closed stop, says players finish on the stops that are left, and names the reward only earlier visitors can claim', async () => {
    const html = await render()
    expect(html).toContain('A stop has left the Trail')
    expect(html).toContain('the partnership with Sample Print Shop has ended')
    expect(html).toContain('Players finish on the stops that are left')
    expect(html).toContain('Rewards this puts out of reach')
    expect(html).toContain('Print Shop poster needs Sample Print Shop. Only players who already confirmed that stop can claim it.')
    expect(html).not.toContain('Finisher stamp')
    expect(html).not.toMatch(/—/)
  })

  it('says nothing about rewards while every stop is open', async () => {
    mocks.facts = facts('accepted')
    const html = await render()
    expect(html).not.toContain('has left the Trail')
    expect(html).not.toContain('Rewards this puts out of reach')
  })

  it('keeps a way back, and shows an unavailable state when the read fails', async () => {
    mocks.facts = 'down'
    const html = await render()
    expect(html).toContain('Route health is unavailable')
    expect(html).toContain('data-back="/hunts/edit"')
  })

  it('is not found for a person with no role on the Trail, an unknown Trail, and while claims are off; signed out goes to sign in', async () => {
    mocks.allowed = false
    await expect(render()).rejects.toThrow('NOT_FOUND')
    mocks.allowed = true
    await expect(render('no-such-trail')).rejects.toThrow('NOT_FOUND')
    mocks.on = false
    await expect(render()).rejects.toThrow('NOT_FOUND')
    mocks.on = true
    mocks.profileId = null
    await expect(render()).rejects.toThrow('/sign-in?next=/hunts/sample-trail/health')
  })
})
