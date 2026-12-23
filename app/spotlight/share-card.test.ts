import { beforeEach, describe, expect, it, vi } from 'vitest'

// The share card of a personal Spotlight carries the member's name, bio and photo. Every other card sits on the
// CDN for a day and is served stale for a week (lib/og/deliver.ts); here that kept them readable long after an
// unpublish, and kept the blank card up after a republish.
const fx = vi.hoisted(() => ({ data: null as unknown, asked: [] as Record<string, unknown>[] }))
vi.mock('@/lib/spotlight/data', () => ({ getPublishedSpotlight: async () => fx.data }))
vi.mock('@/lib/og/stage-card', () => ({
  stageCardResponse: async (req: Record<string, unknown>) => {
    fx.asked.push(req)
    return new Response('card', { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' } })
  },
}))

import Card from './[handle]/opengraph-image'

const card = () => Card({ params: Promise.resolve({ handle: 'sample' }) })

beforeEach(() => {
  fx.asked = []
})

describe('the personal Spotlight share card', () => {
  it('is never held by a shared cache, live or hidden', async () => {
    for (const data of [{ profile: { handle: 'sample', display_name: 'Sample', bio: 'Secret', avatar_url: null } }, null]) {
      fx.data = data
      const res = await card()
      expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate')
      expect(res.headers.get('content-type')).toBe('image/jpeg')
    }
  })

  it('names nobody once the page is hidden', async () => {
    fx.data = null
    await card()
    expect(JSON.stringify(fx.asked)).not.toMatch(/sample|secret/i)
  })
})
