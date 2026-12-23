import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the sale switch, the Space read and the meter seam's answer. The entitlement read is real.
const world = vi.hoisted(() => ({
  sellable: true, space: null as null | { id: string; entitlements: unknown }, allowed: false as boolean | 'throws', asked: [] as unknown[][],
}))
vi.mock('@/lib/pricing/settings', () => ({ planMixSellable: async () => world.sellable }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: async () => world.space }))
vi.mock('@/lib/pricing/space-allowance', () => ({
  spaceAllowanceVerdict: async (...args: unknown[]) => {
    world.asked.push(args)
    if (world.allowed === 'throws') throw new Error('unreadable')
    return { allowed: world.allowed }
  },
}))
import { clientReportsAddOnDecision } from './report-addon'

const ask = () => clientReportsAddOnDecision({ spaceSlug: 'sample-studio' })
beforeEach(() => { Object.assign(world, { sellable: true, space: { id: 's1', entitlements: {} }, allowed: false, asked: [] }) })

describe('the client reports add-on', () => {
  it('refuses nobody while the add-on cannot be bought, whatever the meter would say', async () => {
    world.sellable = false
    expect(await ask()).toEqual({ allowed: true })
    expect(world.asked).toEqual([])
  })
  it('once it is on sale, refuses a Space that does not hold it', async () => {
    expect(await ask()).toEqual({ allowed: false })
    expect(world.asked).toEqual([['s1', 'onesky_client_reports', 0]])
  })
  it('follows the meter seam on every request: held, then ended', async () => {
    world.allowed = true
    expect(await ask()).toEqual({ allowed: true })
    world.allowed = false
    expect(await ask()).toEqual({ allowed: false })
  })
  it('a staff grant on the Space opens it without asking the meter; a near miss does not', async () => {
    world.space = { id: 's1', entitlements: { onesky_client_reports: true } }
    expect(await ask()).toEqual({ allowed: true })
    expect(world.asked).toEqual([])
    world.space = { id: 's1', entitlements: { onesky_client_reports: 'yes' } }
    expect(await ask()).toEqual({ allowed: false })
  })
  it('a Space that is gone is refused, and an unreadable answer is thrown for the gate to refuse', async () => {
    world.space = null
    expect(await ask()).toEqual({ allowed: false })
    world.space = { id: 's1', entitlements: {} }
    world.allowed = 'throws'
    await expect(ask()).rejects.toThrow('unreadable')
  })
})
