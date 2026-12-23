import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Listen from './page'

// MOCKED: the session and the purchase list. This reads the page's own frame: where its back link
// goes, and that a purchase list that cannot load says so with a way to ask again.
const seams = vi.hoisted(() => ({ profile: vi.fn(), downloads: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireProfileId: seams.profile, getMyProfileId: seams.profile }))
vi.mock('@/lib/commerce/purchase-library', () => ({ listBuyerDownloads: seams.downloads, buyerDownloadUrl: vi.fn() }))
vi.mock('@/components/templates', () => ({ FocusTemplate: () => null }))
vi.mock('./saved-episodes', () => ({ SavedEpisodes: () => null }))
vi.mock('./actions', () => ({ openPurchase: vi.fn() }))

type Frame = ReactElement<{ back?: { href: string; label: string }; title: string; children: unknown }>
const open = async (params: Record<string, string> = {}) => (await Listen({ searchParams: Promise.resolve(params) })) as Frame
const text = (node: unknown): string => {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  return text((node as ReactElement<{ children?: unknown }>).props?.children)
}

beforeEach(() => {
  vi.clearAllMocks()
  seams.profile.mockResolvedValue('local-member')
  seams.downloads.mockResolvedValue({ cards: [], more: false })
})

describe('Listen', () => {
  it('leads back to My apps', async () => {
    const page = await open()
    expect(page.props.title).toBe('Listen')
    expect(page.props.back).toEqual({ href: '/apps', label: 'My apps' })
  })

  it('says so when there is nothing to open, and offers to try again when purchases cannot load', async () => {
    expect(text((await open()).props.children)).toContain('No downloads or links on this page.')
    seams.downloads.mockResolvedValue(null)
    const failed = text((await open()).props.children)
    expect(failed).toContain('Purchases could not load.')
    expect(failed).toContain('Try again')
  })

  it('tells a listener when a purchase link has stopped working', async () => {
    expect(text((await open({ unavailable: '1' })).props.children)).toContain('That link is no longer available.')
  })

  it('asks for a signed-in account before reading anything', async () => {
    seams.profile.mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(open()).rejects.toThrow('NEXT_REDIRECT')
    expect(seams.downloads).not.toHaveBeenCalled()
  })
})
