// LIVE-4805: a Trail a Space owns. The service-role tables and the two Space reads are fakes; the real
// store, venue-standing and decide() run, so this proves who may draft, publish and list it.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const world = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  spaces: {} as Record<string, { id: string; name: string; status: string; ownerProfileId: string }>,
  seats: {} as Record<string, { role: string; status: string } | undefined>,
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const all = () => (world.tables[table] ??= [])
      const filters: ((r: Row) => boolean)[] = []
      let write: { op: 'insert' | 'update'; values: Row } | null = null
      const run = () => {
        if (write?.op === 'insert') {
          const made = { id: `${table}-${all().length + 1}`, ...write.values }
          all().push(made)
          return [made]
        }
        const hit = all().filter((r) => filters.every((f) => f(r)))
        if (write) for (const r of hit) Object.assign(r, write.values)
        return hit
      }
      const q: Record<string, unknown> = {
        select: () => q, order: () => q, limit: () => q,
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
        insert: (values: Row) => { write = { op: 'insert', values }; return q },
        update: (values: Row) => { write = { op: 'update', values }; return q },
        single: async () => ({ data: run()[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
      }
      return q
    },
  }),
}))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => world.spaces[id] ?? null }))
vi.mock('@/lib/spaces/membership', async (original) => ({
  ...(await original<typeof import('@/lib/spaces/membership')>()),
  readSpaceMembershipFresh: async (spaceId: string, profileId: string) => world.seats[`${spaceId}:${profileId}`] ?? null,
}))

import { parseTrailDraft } from './draft'
import { mayRedeem } from './redemption'
import { loadStationFacts } from './redemption-store'
import { authorizeHuntAction, createTrailDraft, listMyTrails, loadTrail, trailStoreFor } from './store'

const draft = parseTrailDraft({ title: 'Harbor walk', stops: [] })

beforeEach(() => {
  world.tables = {}
  world.spaces = {
    studio: { id: 'studio', name: 'Sample Studio', status: 'active', ownerProfileId: 'owner' },
    shop: { id: 'shop', name: 'Sample Shop', status: 'active', ownerProfileId: 'shop-owner' },
  }
  world.seats = {
    'studio:admin': { role: 'admin', status: 'active' },
    'studio:editor': { role: 'editor', status: 'active' },
    'studio:asleep': { role: 'admin', status: 'suspended' },
  }
})

describe('a Trail a Space owns', () => {
  const make = () => createTrailDraft({ ownerProfileId: 'admin', ownerSpaceId: 'studio', draft })

  it('is owned by the Space alone, and remembers who made it', async () => {
    await make()
    expect(world.tables.hunts[0]).toMatchObject({ owner_space_id: 'studio', created_by: 'admin', visibility: 'private' })
    expect(world.tables.hunts[0]).not.toHaveProperty('owner_profile_id')
  })

  it('is drafted and published by the Space owner and any active admin, not only the person who started it', async () => {
    const { huntId } = await make()
    for (const profileId of ['owner', 'admin']) {
      expect(await loadTrail(huntId, { profileId })).toMatchObject({ canPublish: true, hasVenue: true })
      expect(await authorizeHuntAction(huntId, { profileId }, 'publish')).toMatchObject({ ownerSpaceId: 'studio' })
    }
    expect(await trailStoreFor({ profileId: 'owner' }).update(huntId, 1, draft)).toEqual({ applied: true, revision: 2 })
  })

  it.each(['editor', 'asleep', 'shop-owner', 'stranger'])('is not there for %s', async (profileId) => {
    const { huntId } = await make()
    expect(await loadTrail(huntId, { profileId })).toBeNull()
    expect(await trailStoreFor({ profileId }).update(huntId, 1, draft)).toMatchObject({ applied: false })
    expect(world.tables.hunts[0].revision).toBe(1)
  })

  it('leaves the person who made it the moment their seat ends, and everyone while the Space is suspended', async () => {
    const { huntId } = await make()
    world.seats['studio:admin'] = undefined
    expect(await loadTrail(huntId, { profileId: 'admin' })).toBeNull()
    world.spaces.studio.status = 'suspended'
    expect(await loadTrail(huntId, { profileId: 'owner' })).toBeNull()
  })

  it('is listed beside personal Trails, named, and only for the Spaces the server passed', async () => {
    await make()
    await createTrailDraft({ ownerProfileId: 'owner', draft: { ...draft, title: 'Mine' } })
    await createTrailDraft({ ownerProfileId: 'shop-owner', ownerSpaceId: 'shop', draft: { ...draft, title: 'Theirs' } })
    const seen = (await listMyTrails('owner', [{ id: 'studio', name: 'Sample Studio' }])).map((t) => [t.title, t.spaceName])
    expect(seen).toHaveLength(2)
    expect(seen).toEqual(expect.arrayContaining([['Harbor walk', 'Sample Studio'], ['Mine', null]]))
    expect((await listMyTrails('owner')).map((t) => t.title)).toEqual(['Mine'])
  })
})

describe('the station of a Trail a Space owns', () => {
  it('is run by the Space owner and its admins, and by nobody else', async () => {
    const { huntId } = await createTrailDraft({ ownerProfileId: 'admin', ownerSpaceId: 'studio', draft })
    const may = async (who: string) => {
      const facts = await loadStationFacts(who, huntId)
      return facts !== null && mayRedeem(facts, huntId, 1_800_000_000)
    }
    expect(await Promise.all(['owner', 'admin', 'editor', 'asleep', 'shop-owner', 'stranger'].map(may))).toEqual([true, true, false, false, false, false])
  })
})

describe('a personal Trail', () => {
  it('still belongs to its maker alone and reads no Space', async () => {
    const { huntId } = await createTrailDraft({ ownerProfileId: 'admin', draft })
    expect(world.tables.hunts[0]).toMatchObject({ owner_profile_id: 'admin' })
    expect(world.tables.hunts[0]).not.toHaveProperty('owner_space_id')
    expect(await loadTrail(huntId, { profileId: 'admin' })).toMatchObject({ canPublish: true })
    expect(await loadTrail(huntId, { profileId: 'owner' })).toBeNull()
  })
})
