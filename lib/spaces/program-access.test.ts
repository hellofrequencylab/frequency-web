import { describe, it, expect, vi } from 'vitest'
import { getCurrentTeamAccess } from './team-access'

const state = vi.hoisted(() => ({
  gates: true, waived: false,
  seat: { role: 'admin', status: 'active' },
  space: { id: 'studio', ownerProfileId: 'owner', plan: 'business', status: 'active', entitlements: {} },
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => state.gates }))
vi.mock('@/lib/pricing/space-allowance', () => ({ spaceLimitsWaived: async () => state.waived }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'operator' }))
vi.mock('./membership', async () => ({
  ...await import('./membership-core'),
  readSpaceMembershipFresh: async () => state.seat,
}))
vi.mock('./store', () => ({ getSpaceById: async () => state.space }))

describe('Space Program permission', () => {
  it('uses the fresh seat, enabled switch, authoritative plan, waivers and grace window', async () => {
    const allowed = async () => !!(await getCurrentTeamAccess('studio', 'program'))
    expect(await allowed()).toBe(true)
    state.seat.role = 'editor'
    expect(await allowed()).toBe(false)
    state.seat.role = 'admin'
    state.seat.status = 'suspended'
    expect(await allowed()).toBe(false)
    state.seat.status = 'active'
    state.space.entitlements = { program: false }
    expect(await allowed()).toBe(false)
    state.space.entitlements = { billing: { program: true } }
    state.space.plan = 'free'
    expect(await allowed()).toBe(false)
    state.waived = true
    expect(await allowed()).toBe(true)
    state.waived = false
    state.space.entitlements = { program: true }
    expect(await allowed()).toBe(true)
    state.space.entitlements = {}
    state.gates = false
    expect(await allowed()).toBe(true)
    state.space.status = 'suspended'
    expect(await allowed()).toBe(false)
  })
})
