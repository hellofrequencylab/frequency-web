import { expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ view: vi.fn(), events: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => null }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: 'hub', plan: 'collective', status: 'active', ownerProfileId: 'owner' }),
}))
vi.mock('@/lib/collective/partners-store', () => ({ loadPartnersView: mocks.view, loadPartnersCalendarWindow: mocks.events }))
import { loadPartnersMonth } from './actions'

it('rejects outages for retry, rechecks consent and resolves genuine empty months', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const view = { listings: [], names: {} }
    mocks.view.mockRejectedValueOnce(new Error('consent offline')).mockResolvedValue(view)
    mocks.events.mockRejectedValueOnce(new Error('inventory offline')).mockResolvedValue([])
    await expect(loadPartnersMonth('hub', 2026, 10)).rejects.toThrow('could not be loaded')
    await expect(loadPartnersMonth('hub', 2026, 10)).rejects.toThrow('could not be loaded')
    expect(await loadPartnersMonth('hub', 2026, 10)).toEqual([])
    expect(mocks.view).toHaveBeenCalledTimes(3)
    expect(mocks.events).toHaveBeenCalledTimes(2)
  } finally {
    log.mockRestore()
  }
})
