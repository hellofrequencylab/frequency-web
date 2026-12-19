import { it, expect, vi } from 'vitest'
import { firstCircle, loadCirclesToExplore } from './circles-to-explore'

const db = vi.hoisted(() => ({ eq: vi.fn(), status: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => {
  const q = {
    from: () => q, select: () => q, in: db.status.mockReturnThis(), eq: db.eq.mockReturnThis(), order: () => q,
    limit: async () => ({ data: [
      { id: 'mine', name: 'My group', slug: 'mine', member_count: 500 },
      { id: 'a', name: 'Community', slug: 'a', member_count: 100 },
      { id: 'b', name: 'Clay', slug: 'b', about: 'Try ceramics', member_count: 2 },
    ] }),
  }
  return q
} }))
it('puts a small matching listed Circle first without disclosing private input or repeating memberships', async () => {
  const welcome = await loadCirclesToExplore({ mine: ['mine'], home: null, welcomeInterests: ['Private detail', 'CERAMICS'] })
  expect(welcome.map(c => c.slug)).toEqual(['b', 'a'])
  expect(welcome[0].reason).toMatch(/interest/)
  expect(JSON.stringify(welcome)).not.toContain('Private')
  expect(db.eq).toHaveBeenCalledWith('unlisted', false)
  expect(db.status).toHaveBeenCalledWith('status', expect.arrayContaining(['forming', 'active']))
  const normal = await loadCirclesToExplore({ mine: ['mine'], home: null })
  expect(normal[0].slug).toBe('a')
  expect(normal[0].reason).toBeUndefined()
})
it('does not invent a match when no interests or no inventory are available', () => {
  expect(firstCircle([], ['art'])).toEqual([])
  const row = { id: 'a', name: 'Martial arts', about: null, slug: 'a', distanceMi: 4, memberCount: 8, place: null, imageUrl: null }
  expect(firstCircle([row], ['art'])[0].reason).toMatch(/Closest/)
})
