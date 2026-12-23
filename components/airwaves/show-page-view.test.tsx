import type { ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Show page in both designs. MOCKED render on the server renderer: the episode list and the
// subscribe control are stubs, and the hero lookup answers nothing. The DAWN page runs the real
// DetailTemplate, so the back link asserted here is the one a listener gets. No browser was used.
const world = vi.hoisted(() => ({ design: 'dawn' }))
vi.mock('@/lib/theme/design', () => ({ get SITE_DESIGN() { return world.design } }))
vi.mock('@/app/themes/active/members-b', () => ({}))
vi.mock('next/link', () => ({ default: 'a' }))
vi.mock('@/lib/layout/detail-hero', () => ({ resolveDetailHero: async () => ({}) }))
vi.mock('@/lib/airwaves/bookmark-actions', () => ({ setEpisodeSaved: async () => true }))
vi.mock('@/components/airwaves/show-episodes', () => ({
  ShowEpisodes: ({ episodes }: { episodes: Array<{ id: string; title: string; src: string }> }) => (
    <ul>{episodes.map((episode) => <li key={episode.id} data-src={episode.src}>{episode.title}</li>)}</ul>
  ),
}))
vi.mock('@/components/airwaves/show-subscribe', () => ({ ShowSubscribe: ({ feedUrl }: { feedUrl: string }) => <a href={feedUrl}>Subscribe</a> }))
vi.mock('@/components/frequency/members/shared/members-body', () => ({ MembersBody: ({ children }: { children: ReactNode }) => <div data-members>{children}</div> }))
vi.mock('@/components/layout/page-admin-bar', () => ({ PageAdminBar: () => null }))

const { ShowPageView } = await import('./show-page-view')

const REC = '11111111-1111-4111-8111-111111111111'
const space = { id: 'studio', slug: 'sample-studio', name: 'Sample Studio', brandName: null } as never
const feed = (episodes = 1) => ({
  show: { id: 'show-1', slug: 'river', title: 'River', description: 'Morning recordings', author: 'Local Member', language: 'en', itunesCategory: null },
  coverUrl: null,
  episodes: Array.from({ length: episodes }, () => ({
    recording: { id: REC, slug: null, mediaKind: 'audio', title: 'Morning Drift', description: null, publishedAt: '2027-01-05T00:00:00Z', durationSeconds: 600, transcript: null, chapters: null },
    enclosure: { url: `/api/airwaves/media/${REC}/audio.mp3`, mime: 'audio/mpeg', bytes: 1234 },
  })),
}) as never

async function render(episodes = 1) {
  const stream = await renderToReadableStream(await ShowPageView({ slug: 'sample-studio', showSlug: 'river', space, feed: feed(episodes) }))
  await stream.allReady
  // React marks the join between static and inserted text with an empty comment. Drop it.
  return (await new Response(stream).text()).replaceAll('<!-- -->', '')
}
const backLinks = (markup: string) => [...markup.matchAll(/<a[^>]*href="\/spaces\/sample-studio"[^>]*>(.*?)<\/a>/g)].map((hit) => hit[0])

beforeEach(() => { world.design = 'dawn' })

describe('the Show page back link', () => {
  it('DAWN: one link back to the Space, named after it, above the Show', async () => {
    const markup = await render()
    const links = backLinks(markup)
    expect(links).toHaveLength(1)
    expect(links[0]).toContain('mu-back')
    expect(links[0]).toContain('Sample Studio')
    expect(markup.indexOf(links[0])).toBeLessThan(markup.indexOf('River</h1>'))
    expect((markup.match(/<h1/g) ?? []).length).toBe(1)
  })

  it('DAWN: the back link is there for a Show with no episodes, beside the empty state', async () => {
    const markup = await render(0)
    expect(backLinks(markup)).toHaveLength(1)
    expect(markup).not.toContain('<li')
  })

  it('Frequency design: one link back to the Space, named after it', async () => {
    world.design = 'frequency'
    const markup = await render()
    const links = backLinks(markup)
    expect(links).toHaveLength(1)
    expect(links[0]).toContain('Sample Studio</a>')
    const empty = await render(0)
    expect(backLinks(empty)).toHaveLength(1)
    expect(empty).toContain('No episodes yet')
  })

  it('hands the episodes the door address, never a storage address, in both designs', async () => {
    for (const design of ['dawn', 'frequency']) {
      world.design = design
      const markup = await render()
      expect(markup).toContain(`data-src="/api/airwaves/media/${REC}/audio.mp3"`)
      expect(markup).not.toContain('/object/public/')
    }
  })
})
