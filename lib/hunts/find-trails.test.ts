// LIVE-4806: what the find page may name. A small in-memory client serves the FH tables; the real
// readers run, so a private, unlisted, paused or not yet approved Trail is proved absent.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const world = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, broken: '' }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const filters: ((r: Row) => boolean)[] = []
      let order: string | null = null
      let insert: Row | null = null
      const run = () => {
        if (world.broken === table) return { data: null, error: { message: 'down' } }
        if (insert) { (world.tables[table] ??= []).push(insert); return { data: null, error: null } }
        const rows = (world.tables[table] ?? []).filter((r) => filters.every((f) => f(r)))
        const by = order
        return { data: by ? rows.sort((a, b) => String(b[by]).localeCompare(String(a[by]))) : rows, error: null }
      }
      const q: Record<string, unknown> = {
        select: () => q, limit: () => q,
        order: (c: string) => { order = c; return q },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
        not: (c: string) => { filters.push((r) => r[c] != null); return q },
        insert: (v: Row) => { insert = { created_at: new Date(2027, 0, (world.tables[table] ?? []).length + 1).toISOString(), ...v }; return q },
        maybeSingle: async () => { const r = run(); return { data: (r.data as Row[] | null)?.[0] ?? null, error: r.error } },
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
      }
      return q
    },
  }),
}))

import { answerListing } from './moderation-store'
import { listPublicTrails, listStartedTrails, readPublicTrails } from './run-store'

const hunt = (id: string, over: Row = {}) => ({ id, slug: `${id}-walk`, visibility: 'public', status: 'live', current_version_id: `${id}-v1`, updated_at: id, ...over })
const version = (id: string, v = 'v1') => ({ id: `${id}-${v}`, hunt_id: id, status: 'published', trail_title: `${id} walk`, trail_hook: 'A hook', trail_area: 'The harbor' })
const run = (huntId: string, who: string, over: Row = {}) => ({ hunt_id: huntId, version_id: `${huntId}-v1`, subject_profile_id: who, state: 'active', last_activity_at: '1', ...over })

beforeEach(() => {
  world.broken = ''
  world.tables = {
    hunts: [hunt('a'), hunt('b'), hunt('unlisted', { visibility: 'unlisted' }), hunt('private', { visibility: 'private' }), hunt('paused', { status: 'paused' }), hunt('draft', { current_version_id: null })],
    hunt_versions: ['a', 'b', 'unlisted', 'private', 'paused'].map((id) => version(id)),
    hunt_audit: [],
    hunt_runs: [],
  }
})
const titles = async () => (await listPublicTrails())?.map((t) => t.title)

describe('the public list', () => {
  it('names nothing until a person has looked, and only that Trail once they have', async () => {
    expect(await titles()).toEqual([])
    expect((await readPublicTrails())?.map((t) => [t.huntId, t.listing])).toEqual([['b', 'waiting'], ['a', 'waiting']])
    expect(await answerListing('staff', { huntId: 'a', versionId: 'a-v1', list: true })).toBe(true)
    expect(await listPublicTrails()).toEqual([{ slug: 'a-walk', title: 'a walk', description: 'A hook', area: 'The harbor' }])
    expect(world.tables.hunt_audit[0]).toMatchObject({ actor_profile_id: 'staff', action: 'listing_approved', target_id: 'a-v1' })
  })

  it('follows the newest answer, so a Trail can be taken off again', async () => {
    await answerListing('staff', { huntId: 'a', versionId: 'a-v1', list: true })
    await answerListing('staff', { huntId: 'a', versionId: 'a-v1', list: false })
    expect(await titles()).toEqual([])
  })

  it('waits for a new look when a new edition goes live', async () => {
    await answerListing('staff', { huntId: 'a', versionId: 'a-v1', list: true })
    world.tables.hunt_versions.push(version('a', 'v2'))
    world.tables.hunts[0].current_version_id = 'a-v2'
    expect(await titles()).toEqual([])
    // The old edition can no longer be answered for.
    expect(await answerListing('staff', { huntId: 'a', versionId: 'a-v1', list: true })).toBe(false)
  })

  it('cannot be used to list an unlisted, private or paused Trail', async () => {
    for (const id of ['unlisted', 'private', 'paused']) expect(await answerListing('staff', { huntId: id, versionId: `${id}-v1`, list: true })).toBe(false)
    expect(world.tables.hunt_audit).toEqual([])
  })

  it('says it could not be read instead of claiming there are none', async () => {
    world.broken = 'hunt_audit'
    expect(await listPublicTrails()).toBeNull()
  })
})

describe('the Trails a member started', () => {
  it('lists only their own, one per Trail, newest first, including an unlisted one', async () => {
    world.tables.hunt_runs = [
      run('unlisted', 'me', { last_activity_at: '1' }), run('a', 'me', { last_activity_at: '2' }), run('a', 'me', { version_id: 'a-v0', last_activity_at: '0' }),
      run('paused', 'me', { state: 'completed', last_activity_at: '0' }), run('b', 'someone-else'), run('b', 'me', { state: 'withdrawn' }),
    ]
    expect((await listStartedTrails('me'))?.map((t) => [t.slug, t.paused, t.finished])).toEqual([['a-walk', false, false], ['unlisted-walk', false, false], ['paused-walk', true, true]])
  })

  it('drops a Trail that went private or ended', async () => {
    world.tables.hunt_runs = [run('private', 'me'), run('a', 'me')]
    world.tables.hunts[0].status = 'ended'
    expect(await listStartedTrails('me')).toEqual([])
  })
})
