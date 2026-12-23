import { beforeEach, describe, expect, it, vi } from 'vitest'

// THE SHARE CARD OF A SPACE SPOTLIGHT GOES WHEN THE SPOTLIGHT IS UNPUBLISHED. It borrowed the Space profile's
// card whatever the publish switch said, on the CDN for a day and stale for a week (lib/og/deliver.ts), so a
// link to a withdrawn Spotlight still previewed as the live page. The real route and the real publish reader
// run here; the Space lookup and the card painters are fakes.
const fx = vi.hoisted(() => ({
  space: null as { slug: string; preferences: unknown } | null,
  spaceCards: [] as string[],
  blankCards: [] as Record<string, unknown>[],
}))
const CDN = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
const card = () => new Response('card', { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': CDN } })
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async (slug: string) => (fx.space?.slug === slug ? fx.space : null) }))
vi.mock('@/lib/og/space-card', () => ({ spaceCardResponse: async (slug: string) => (fx.spaceCards.push(slug), card()) }))
vi.mock('@/lib/og/stage-card', () => ({ stageCardResponse: async (req: Record<string, unknown>) => (fx.blankCards.push(req), card()) }))

import Card from './opengraph-image'

const ask = (slug = 'sample-studio') => Card({ params: Promise.resolve({ slug }) })
const HIDDEN = 'public, max-age=0, must-revalidate'

beforeEach(() => {
  fx.space = { slug: 'sample-studio', preferences: { spotlight: { published: true } } }
  fx.spaceCards = []
  fx.blankCards = []
})

describe('the Space Spotlight share card', () => {
  it('is the Space card while the Spotlight is published, and no shared cache holds it', async () => {
    const res = await ask()
    expect(fx.spaceCards).toEqual(['sample-studio'])
    expect(fx.blankCards).toEqual([])
    expect(res.headers.get('cache-control')).toBe(HIDDEN)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
  })

  it.each([
    ['unpublished', { spotlight: { published: false, layout: { rows: [] } } }],
    ['never published', {}],
  ])('names no Space once the Spotlight is %s', async (_label, preferences) => {
    fx.space = { slug: 'sample-studio', preferences }
    const res = await ask()
    expect(fx.spaceCards).toEqual([])
    expect(fx.blankCards).toHaveLength(1)
    expect(JSON.stringify(fx.blankCards)).not.toMatch(/sample|studio/i)
    expect(res.headers.get('cache-control')).toBe(HIDDEN)
  })

  it('a Space that is hidden, suspended or not there gets the same blank card', async () => {
    fx.space = null
    const res = await ask()
    expect(fx.spaceCards).toEqual([])
    expect(JSON.stringify(fx.blankCards)).not.toMatch(/sample|studio/i)
    expect(res.headers.get('cache-control')).toBe(HIDDEN)
  })

  it('publish, unpublish, publish again: the card follows the switch each time', async () => {
    const seen: string[] = []
    for (const published of [true, false, true, false]) {
      fx.space = { slug: 'sample-studio', preferences: { spotlight: { published } } }
      fx.spaceCards = []
      await ask()
      seen.push(fx.spaceCards.length ? 'space' : 'blank')
    }
    expect(seen).toEqual(['space', 'blank', 'space', 'blank'])
  })

  it('the Spotlight of a second Space is not touched by the first one going dark', async () => {
    fx.space = { slug: 'second-studio', preferences: { spotlight: { published: true } } }
    await ask('sample-studio')
    await ask('second-studio')
    expect(fx.spaceCards).toEqual(['second-studio'])
  })
})
