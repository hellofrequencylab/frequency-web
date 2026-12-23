import type { ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Shows index of a Space, /spaces/<slug>/podcasts. MOCKED render on the server renderer: the Space
// lookup, the Show list and the cover lookup are stand-ins, and the page chrome is a stub that prints
// what it was handed. No browser was used. Whether a visitor may see the Space at all is decided one
// level up, in app/(main)/spaces/[slug]/layout.tsx, which answers not found for a hidden Space.
const m = vi.hoisted(() => ({ space: vi.fn(), shows: vi.fn(), asset: vi.fn(), meta: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('next/link', () => ({ default: 'a' }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: m.space }))
vi.mock('@/lib/airwaves/shows', () => ({ listShowsForSpace: m.shows, getAssetMeta: m.asset }))
vi.mock('@/lib/layout/index-hero', () => ({ resolveIndexHero: async () => ({}) }))
vi.mock('@/lib/spaces/profile-metadata', () => ({ spaceProfileMetadata: m.meta }))
vi.mock('@/components/templates', () => ({
  IndexTemplate: ({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) => (
    <main><p>{eyebrow}</p><h1>{title}</h1><p>{description}</p>{children}</main>
  ),
}))

const { default: ShowsIndexPage, generateMetadata } = await import('./page')

const show = (slug: string, change: Record<string, unknown> = {}) => ({
  id: `show-${slug}`, slug, title: `The ${slug} show`, description: `About ${slug}`, author: 'Local Member',
  itunesCategory: null, coverAssetId: null, status: 'published', feedVisibility: 'public', ...change,
})
const params = (slug = 'sample-studio') => ({ params: Promise.resolve({ slug }) })
async function render(slug?: string) {
  const stream = await renderToReadableStream(await ShowsIndexPage(params(slug)))
  await stream.allReady
  return new Response(stream).text()
}

beforeEach(() => {
  vi.clearAllMocks()
  m.space.mockResolvedValue({ id: 'studio', slug: 'sample-studio', name: 'Sample Studio', brandName: null })
  m.shows.mockResolvedValue([show('river'), show('tide', { coverAssetId: 'cover-1' })])
  m.asset.mockImplementation(async (id: string | null) => (id ? { url: 'https://media.example.test/cover.png' } : null))
})

describe('the Shows index of a Space', () => {
  it('lists each published Show with a public feed as a link to its Show page', async () => {
    const markup = await render()
    expect(markup).toContain('Airwaves')
    expect(markup).toContain('<h1>Shows</h1>')
    expect(markup).toContain('Podcasts from Sample Studio.')
    expect(markup).toContain('href="/spaces/sample-studio/podcasts/river"')
    expect(markup).toContain('href="/spaces/sample-studio/podcasts/tide"')
    expect(markup).toContain('The river show')
    expect(markup).toContain('About tide')
    expect(markup).toContain('https://media.example.test/cover.png')
    expect(m.shows).toHaveBeenCalledWith('studio')
  })

  it('leaves out a draft Show, an archived Show and a Show whose feed is not public', async () => {
    m.shows.mockResolvedValue([
      show('river'),
      show('draft', { status: 'draft' }),
      show('archived', { status: 'archived' }),
      show('members', { feedVisibility: 'private' }),
    ])
    const markup = await render()
    expect(markup).toContain('/podcasts/river')
    for (const hidden of ['draft', 'archived', 'members']) {
      expect(markup).not.toContain(`/podcasts/${hidden}`)
      expect(markup).not.toContain(`The ${hidden} show`)
    }
  })

  it('uses the brand name when the Space has one', async () => {
    m.space.mockResolvedValue({ id: 'studio', slug: 'sample-studio', name: 'Sample Studio', brandName: 'Studio Sessions' })
    expect(await render()).toContain('Podcasts from Studio Sessions.')
  })

  it('is not found when the Space does not exist, and reads no Shows', async () => {
    m.space.mockResolvedValue(null)
    await expect(render('nowhere')).rejects.toThrow('NOT_FOUND')
    expect(m.shows).not.toHaveBeenCalled()
  })

  it('is not found when the Space has no Show to list, so an empty catalog is never a page', async () => {
    for (const list of [[], [show('draft', { status: 'draft' })]]) {
      m.shows.mockResolvedValue(list)
      await expect(render()).rejects.toThrow('NOT_FOUND')
    }
  })

  it('names itself Shows and claims no address of its own when there is nothing to list', async () => {
    m.shows.mockResolvedValue([])
    expect(await generateMetadata(params())).toEqual({ title: 'Shows' })
    expect(m.meta).not.toHaveBeenCalled()
    m.shows.mockResolvedValue([show('river')])
    await generateMetadata(params())
    expect(m.meta).toHaveBeenCalledWith('sample-studio', expect.objectContaining({ segment: 'podcasts', label: 'Shows' }))
  })
})
