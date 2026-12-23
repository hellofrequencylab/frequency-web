import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadBookmarks, openPurchase } from './actions'

// Purchases and refunds belong to commerce (Path A). Its answer is FAKED here at the existing
// boundary, lib/commerce/purchase-library.ts (buyerDownloadUrl). These prove what Listen does with
// that answer on any device: the account decides, the browser holds nothing that opens a purchase.

const seams = vi.hoisted(() => ({
  profile: vi.fn(), url: vi.fn(), saved: vi.fn(), limit: vi.fn(),
  redirect: vi.fn((to: string) => { throw new Error('redirect:' + to) }),
}))
vi.mock('next/navigation', () => ({ redirect: seams.redirect }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: seams.profile }))
vi.mock('@/lib/commerce/purchase-library', () => ({ buyerDownloadUrl: seams.url }))
vi.mock('@/lib/airwaves/saved', () => ({ savedEpisodes: seams.saved }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: seams.limit }))

const ITEM = '44444444-4444-4444-8444-444444444444'
const open = () => openPurchase(ITEM, 'downloads.example.test').catch((error: Error) => error.message)

beforeEach(() => {
  vi.clearAllMocks()
  seams.profile.mockResolvedValue('local-member')
  seams.limit.mockResolvedValue(true)
})

describe('opening a purchase from Listen', () => {
  it('opens a paid purchase for its buyer on any device: only the account and the item are asked', async () => {
    seams.url.mockResolvedValue('https://downloads.example.test/album')
    expect(await open()).toBe('redirect:https://downloads.example.test/album')
    expect(await open()).toBe('redirect:https://downloads.example.test/album')
    expect(seams.url).toHaveBeenCalledTimes(2)
    expect(seams.url).toHaveBeenLastCalledWith('local-member', ITEM, 'downloads.example.test')
  })

  it('shows the unavailable notice once the purchase is refunded or withdrawn, on the same link', async () => {
    seams.url.mockResolvedValueOnce('https://downloads.example.test/album').mockResolvedValue(null)
    expect(await open()).toBe('redirect:https://downloads.example.test/album')
    expect(await open()).toBe('redirect:/apps/listen?unavailable=1')
    expect(await open()).toBe('redirect:/apps/listen?unavailable=1')
  })

  it('sends a signed-out visitor to sign in without asking commerce', async () => {
    seams.profile.mockResolvedValue(null)
    expect(await open()).toBe('redirect:/sign-in?next=/apps/listen')
    expect(seams.url).not.toHaveBeenCalled()
  })
})

describe('loading saved episodes on Listen', () => {
  it('checks playback for the signed-in account only, and reads nothing when signed out or throttled', async () => {
    seams.saved.mockResolvedValue([])
    expect(await loadBookmarks([ITEM])).toEqual([])
    expect(seams.saved).toHaveBeenCalledWith('local-member', [ITEM])
    seams.limit.mockResolvedValue(false)
    expect(await loadBookmarks([ITEM])).toBeNull()
    seams.profile.mockResolvedValue(null)
    expect(await loadBookmarks([ITEM])).toBeNull()
    expect(seams.saved).toHaveBeenCalledTimes(1)
  })
})
