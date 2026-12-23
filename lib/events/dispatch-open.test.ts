import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4640. An event update is stored with audience_scope 'global', so every member's right rail
// and Around You page listed every host's update, private events included, and /nearby/<id> served
// any published Dispatch to anyone with the link. The client is a fake service role: it applies the
// filters it is given and nothing else, exactly as the real one bypasses RLS.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, writes: [] as string[], caller: null as string | null }))
const at = (row: Row, path: string) => path.split('.').reduce<unknown>((v, k) => (v as Row | undefined)?.[k], row)
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  let single = false
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'order', 'limit']) q[m] = () => q
  q.eq = (k: string, v: unknown) => { tests.push((r) => at(r, k) === v); return q }
  q.neq = (k: string, v: unknown) => { tests.push((r) => at(r, k) !== v); return q }
  q.is = (k: string, v: unknown) => { tests.push((r) => (at(r, k) ?? null) === v); return q }
  q.not = (k: string, _op: string, v: unknown) => { tests.push((r) => (at(r, k) ?? null) !== v); return q }
  q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(at(r, k))); return q }
  q.insert = () => { fx.writes.push(table); return q }
  q.maybeSingle = () => { single = true; return q }
  q.then = (resolve: (v: unknown) => void) => {
    const rows = (fx.tables[table] ?? []).filter((r) => tests.every((t) => t(r)))
    return resolve({ data: single ? rows[0] ?? null : rows, error: null })
  }
  return q
} }) }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => (fx.caller ? { id: fx.caller } : null) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/server', () => ({ after: () => {} }))
vi.mock('@/lib/email', () => ({}))
vi.mock('@/lib/push', () => ({}))
vi.mock('@/lib/comms/send-gate', () => ({}))

const { openableDispatchIds, viewerMayOpenDispatch } = await import('./dispatch-audience')
const { getRecentDispatchesForProfile } = await import('@/lib/dispatches')
const { addDispatchComment, castVote, toggleDispatchLike } = await import('@/app/(main)/nearby/actions')

const dispatch = (id: string, over: Row): Row => ({
  id, title: id, author_id: 'p-host', audience_scope: 'global', audience_id: null, dispatch_type: 'post',
  status: 'published', hidden_at: null, published_at: '2026-12-01T00:00:00Z', ...over,
})
const event = (id: string, visibility: string, scope: string | null): Row => ({
  id, slug: id, visibility, scope_type: scope ? 'circle' : null, scope_id: scope, host_id: 'p-host', geog: null,
})

beforeEach(() => {
  fx.writes = []
  fx.caller = null
  fx.tables = {
    dispatches: [
      dispatch('d-news', {}),
      dispatch('d-private', { dispatch_type: 'event' }),
      dispatch('d-circle-event', { dispatch_type: 'event' }),
      dispatch('d-public', { dispatch_type: 'event' }),
      dispatch('d-space', { audience_scope: 'space', audience_id: 's1' }),
    ],
    event_dispatches: [
      { dispatch_id: 'd-private', event_id: 'e-private', event: event('e-private', 'private', null) },
      { dispatch_id: 'd-circle-event', event_id: 'e-circle', event: event('e-circle', 'circle_only', 'c1') },
      { dispatch_id: 'd-public', event_id: 'e-public', event: event('e-public', 'public', null) },
    ],
    event_rsvps: [{ id: 'r1', event_id: 'e-private', profile_id: 'p-guest', status: 'going', muted: false }],
    event_cohosts: [
      { event_id: 'e-private', profile_id: 'p-cohost', status: 'accepted' },
      { event_id: 'e-private', profile_id: 'p-invited', status: 'invited' },
    ],
    memberships: [{ profile_id: 'p-circle', circle_id: 'c1', status: 'active' }],
    circles: [{ id: 'c1', hub_id: null }],
    space_members: [{ space_id: 's1', profile_id: 'p-space', status: 'active' }],
  }
})

const titles = async (id: string) => (await getRecentDispatchesForProfile(id, { limit: 10 })).map((d) => d.id).sort()

describe('the Dispatches list in the right rail', () => {
  it('a member with no tie to an event is not shown its update', async () => {
    expect(await titles('p-stranger')).toEqual(['d-news'])
  })
  it('a guest gets the update for the event they answered, as the composer promises', async () => {
    expect(await titles('p-guest')).toEqual(['d-news', 'd-private'])
  })
  it('a member of the hosting Circle gets that Circle\'s event update', async () => {
    expect(await titles('p-circle')).toEqual(['d-circle-event', 'd-news'])
  })
})

describe('opening a Dispatch by its link', () => {
  const rows = () => fx.tables.dispatches as unknown as Parameters<typeof openableDispatchIds>[0]
  it.each([
    ['p-stranger', ['d-news', 'd-public']],
    ['p-invited', ['d-news', 'd-public']],
    ['p-guest', ['d-news', 'd-private', 'd-public']],
    ['p-cohost', ['d-news', 'd-private', 'd-public']],
    ['p-circle', ['d-circle-event', 'd-news', 'd-public']],
    ['p-space', ['d-news', 'd-public', 'd-space']],
    [null, ['d-news']],
  ])('%s opens only what reaches them', async (viewer, expected) => {
    expect([...(await openableDispatchIds(rows(), viewer))].sort()).toEqual(expected)
  })
  it('the author opens all of their own', async () => {
    expect((await openableDispatchIds(rows(), 'p-host')).size).toBe(5)
  })
  it('an event update with no event behind it, a draft, and a hidden one stay shut', async () => {
    fx.tables.event_dispatches = []
    expect(await viewerMayOpenDispatch('d-private', 'p-guest')).toBe(false)
    fx.tables.dispatches = [dispatch('d-draft', { status: 'draft' }), dispatch('d-hidden', { hidden_at: '2026-12-02T00:00:00Z' })]
    expect(await viewerMayOpenDispatch('d-draft', 'p-stranger')).toBe(false)
    expect(await viewerMayOpenDispatch('d-hidden', 'p-stranger')).toBe(false)
  })
})

describe('liking, commenting and voting', () => {
  it('is refused, and writes nothing, on a Dispatch the member cannot open', async () => {
    fx.caller = 'p-stranger'
    await expect(toggleDispatchLike('d-private')).rejects.toThrow('not available to you')
    await expect(addDispatchComment('d-space', 'hello')).rejects.toThrow('not available to you')
    await expect(castVote('o1', 'd-private')).rejects.toThrow('not available to you')
    expect(fx.writes).toEqual([])
  })
  it('still works for a guest', async () => {
    fx.caller = 'p-guest'
    await toggleDispatchLike('d-private')
    expect(fx.writes).toEqual(['dispatch_likes'])
  })
})
