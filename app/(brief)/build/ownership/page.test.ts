import { describe, expect, it, vi } from 'vitest'
import { buildGate } from '../_library/gate'
import { BUILD_PAGES } from '../build-pages'
import { PRIVATE_PAGES } from '@/lib/how/brief-events'
import OwnershipPage, { dynamic, metadata } from './page'

vi.mock('../_library/gate', () => ({ buildGate: vi.fn() }))
vi.mock('@/components/frequency/site/shell/private-page-tracker', () => ({ PrivatePageTracker: () => null }))

describe('The Fifth Seat library page', () => {
  it('opens the proposal only after the library checks the ownership item', async () => {
    vi.mocked(buildGate).mockResolvedValueOnce('locked')
    expect(await OwnershipPage()).toBe('locked')
    expect(buildGate).toHaveBeenCalledWith('ownership')
    vi.mocked(buildGate).mockResolvedValueOnce(null)
    expect(await OwnershipPage()).toBeTruthy()
  })

  it('is registered, unindexed and rendered for each visitor', () => {
    expect(dynamic).toBe('force-dynamic')
    expect(metadata.robots).toMatchObject({ index: false, follow: false })
    expect(BUILD_PAGES.filter(page => page.href === '/build/ownership')).toHaveLength(1)
    expect(PRIVATE_PAGES).toContain('/build/ownership')
  })
})
