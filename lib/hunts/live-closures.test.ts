// Owner decision, 21 December 2026: a venue Space that is not active closes its stops, the same way a
// withdrawn partner's do. Mocked: the service-role reads. Real: the closure rule (closures.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest'

type R = Record<string, unknown>
const world = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, failing: null as string | null, asked: [] as string[] }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      world.asked.push(table)
      let rows = world.tables[table] ?? []
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { rows = rows.filter((r: R) => r[c] === v); return q },
        in: (c: string, vs: unknown[]) => { rows = rows.filter((r: R) => vs.includes(r[c])); return q },
        then: (res: (v: unknown) => unknown) =>
          Promise.resolve(world.failing === table ? { data: null, count: null, error: { message: 'down' } } : { data: rows, count: rows.length, error: null }).then(res),
      }
      return q
    },
  }),
}))

import { loadClosedPlacements, loadClosedPlacementsBeforeSpaces } from './live-closures'

const NOW = '2026-12-21T12:00:00Z'
const space = (id: string) => world.tables.spaces.find((s) => s.id === id)!

beforeEach(() => {
  world.failing = null
  world.asked.length = 0
  world.tables = {
    // Stop 1 at the Studio that runs the Hunt (no partner row), stop 2 at the Shop, stop 3 at the Cafe.
    hunt_mission_placements: [
      { hunt_id: 'h1', version_id: 'v1', placement_id: 'pl-1', venue_space_id: 'studio' },
      { hunt_id: 'h1', version_id: 'v1', placement_id: 'pl-2', venue_space_id: 'shop' },
      { hunt_id: 'h1', version_id: 'v1', placement_id: 'pl-3', venue_space_id: 'cafe' },
      { hunt_id: 'h1', version_id: 'v1', placement_id: 'pl-4', venue_space_id: null },
    ],
    hunt_placements: ['pl-1', 'pl-2', 'pl-3', 'pl-4'].map((id) => ({ id, hunt_id: 'h1', revoked_at: null })),
    hunt_partners: ['shop', 'cafe'].map((space_id) => ({ hunt_id: 'h1', space_id, status: 'accepted', effective_at: '2026-01-01T00:00:00Z', revoked_at: null })),
    spaces: ['studio', 'shop', 'cafe', 'elsewhere'].map((id) => ({ id, status: 'active' })),
  }
})

describe('loadClosedPlacements and the venue Space', () => {
  it('closes nothing while every Space is active', async () => {
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual([])
  })

  it.each(['suspended', 'archived', 'paused'])('closes the stop of a partner whose Space is %s, and only that one', async (status) => {
    space('shop').status = status
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual(['pl-2'])
  })

  it('opens it again as soon as the Space is active', async () => {
    space('shop').status = 'suspended'
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual(['pl-2'])
    space('shop').status = 'active'
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual([])
  })

  it('a Space that hosts no stop here closes nothing, and the Space that runs the Hunt closes its own stop', async () => {
    space('elsewhere').status = 'suspended'
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual([])
    space('studio').status = 'archived'
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual(['pl-1'])
  })

  it('adds to a withdrawn partner and a pulled code, without doubling', async () => {
    space('shop').status = 'suspended'
    world.tables.hunt_partners[0].status = 'withdrawn'
    world.tables.hunt_placements[2].revoked_at = '2026-12-01T00:00:00Z'
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual(['pl-2', 'pl-3'])
  })

  it('reads nothing at all when the Spaces cannot be read or a row is not a Space row: no stop is closed on a guess', async () => {
    space('shop').status = 'suspended'
    world.failing = 'spaces'
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toBeNull()
    world.failing = null
    world.tables.spaces.push({ id: 'cafe' })
    world.tables.spaces = world.tables.spaces.filter((s) => s.status !== 'active' || s.id !== 'cafe')
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toBeNull()
  })

  it('leaves a venue open when its Space row did not come back', async () => {
    world.tables.spaces = world.tables.spaces.filter((s) => s.id !== 'shop')
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual([])
  })

  it('asks for no Space when the edition names no venue', async () => {
    world.tables.hunt_mission_placements = [{ hunt_id: 'h1', version_id: 'v1', placement_id: 'pl-4', venue_space_id: null }]
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual([])
    expect(world.asked).not.toContain('spaces')
  })

  it('the older rule, asked only for the finish fallback, does not read the Space', async () => {
    space('shop').status = 'suspended'
    world.tables.hunt_partners[1].status = 'withdrawn'
    expect(await loadClosedPlacementsBeforeSpaces('h1', 'v1', NOW)).toEqual(['pl-3'])
    expect(world.asked).not.toContain('spaces')
    expect(await loadClosedPlacements('h1', 'v1', NOW)).toEqual(['pl-2', 'pl-3'])
  })
})
