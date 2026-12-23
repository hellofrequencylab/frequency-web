import { beforeEach, describe, expect, it, vi } from 'vitest'

// The app side of the locked Circle count. MOCKED: the service-role client (tables and the two
// database functions), the plan rules at Path A's boundary (the "gates are live" switch and the
// Space verdict) and the best-effort side effects of publishing. What is real here is which call
// each writer makes and what it does with each answer. The lock itself, two clients for the last
// place, rollback and retry are proven on real Postgres in test/local-db/circles_capacity.py.

type Row = Record<string, unknown>
const io = vi.hoisted(() => ({
  live: true, spaceCap: 5 as number | null, tier: 'free',
  rpc: vi.fn(), calls: [] as Array<{ table: string; op: string; row?: Row; opts?: Row }>,
  circle: null as Row | null, hostedCount: 0, slugHeld: false,
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  rpc: io.rpc,
  from(table: string) {
    const q: Record<string, unknown> = {}
    for (const m of ['eq', 'in', 'neq', 'is']) q[m] = () => q
    q.select = () => q
    q.maybeSingle = async () => ({
      data: table === 'circles' ? (io.slugHeld ? { id: 'held' } : io.circle)
        : table === 'profiles' ? { membership_tier: io.tier, community_role: 'host' } : null,
      error: null,
    })
    q.single = async () => ({ data: { id: 'plain-insert' }, error: null })
    q.then = (resolve: (v: unknown) => unknown) => resolve({ count: io.hostedCount, data: [], error: null })
    q.insert = (row: Row) => { io.calls.push({ table, op: 'insert', row }); return q }
    q.update = (row: Row) => { io.calls.push({ table, op: 'update', row }); return q }
    q.upsert = (row: Row, opts: Row) => { io.calls.push({ table, op: 'upsert', row, opts }); return Promise.resolve({ error: null }) }
    return q
  },
}) }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => io.live }))
vi.mock('@/lib/pricing/space-allowance', () => ({
  spaceAllowanceVerdict: async () => ({ enforced: io.spaceCap !== null, allowance: io.spaceCap }),
}))
vi.mock('@/lib/pricing/member-leadership', () => ({
  memberWithinLeadershipAllowance: async (_m: string, _t: string, count: number) => !io.live || io.tier !== 'free' || count < 1,
  CIRCLE_HOST_CAP_MESSAGE: 'You are hosting the Circle your free membership includes. Join Crew to host more.',
}))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: false }) }))
vi.mock('@/lib/zaps', () => ({ awardZapsForAction: async () => {} }))
vi.mock('@/lib/onboarding/training', () => ({ assignTraining: async () => {} }))
vi.mock('@/lib/keystone/store', () => ({ getLocalitySeedSignal: async () => ({ cityKey: null }) }))
vi.mock('@/lib/keystone/instrumentation', () => ({ trackLocalActivitySeeded: () => {} }))
vi.mock('./store', () => ({ stampCircleSpaceId: async (id?: string | null) => id ?? 'root' }))
vi.mock('./templates-data', () => ({
  templatesEnabled: async () => true,
  getTemplateById: async () => null,
  getActiveTemplates: async () => [{ id: 'starter', slug: 'wildheart', name: 'Wildheart', isActive: true, ownerSpaceId: null, sizeLabel: null }],
}))
vi.mock('@/lib/programs/house-programs', () => ({ houseProgramByStarter: () => ({}) }))

const { circleHostCap, spaceCircleCap, createCircleDraftWithinCap, publishCircleWithinCap, CircleCapacityError } = await import('./capacity')
const { publishCircle, remixTemplate } = await import('./remix')
const { createBlankCircleDraft } = await import('./draft')

const db = { rpc: io.rpc }
const writes = (table: string, op: string) => io.calls.filter((c) => c.table === table && c.op === op)
const answer = (data: unknown, error: unknown = null) => io.rpc.mockResolvedValue({ data, error })

beforeEach(() => {
  io.live = true; io.spaceCap = 5; io.tier = 'free'; io.calls = []; io.hostedCount = 0; io.slugHeld = false
  io.circle = { id: 'c1', slug: 'walkers', host_id: 'host', status: 'draft', name: 'Walkers', about: null }
  io.rpc.mockReset()
})

describe('the cap as a number', () => {
  it('a free member may host 1, Crew 5, and nobody is capped while the gates are off', async () => {
    expect([await circleHostCap('free'), await circleHostCap('crew'), await circleHostCap(null)]).toEqual([1, 5, 1])
    io.live = false
    expect(await circleHostCap('free')).toBeNull()
  })
  it('a Space reads its plan\'s number, or none when nothing is enforced', async () => {
    expect(await spaceCircleCap('s')).toBe(5)
    io.spaceCap = null
    expect(await spaceCircleCap('s')).toBeNull()
  })
})

describe('the locked calls', () => {
  it.each(['PGRST202', '42883'])('answer not_installed when the function is missing (%s)', async (code) => {
    answer(null, { code, message: 'no such function' })
    expect(await publishCircleWithinCap(db, { circleId: 'c1', hostId: 'host', cap: 1 })).toEqual({ status: 'not_installed' })
    expect(await createCircleDraftWithinCap(db, { spaceId: 's', hostId: 'host', cap: 5, circle: { name: 'n', slug: 'n' } })).toEqual({ status: 'not_installed' })
  })
  it('answer failed, never not_installed, for any other error or an answer they do not know', async () => {
    answer(null, { code: '57014', message: 'timeout' })
    expect(await publishCircleWithinCap(db, { circleId: 'c1', hostId: 'host', cap: 1 })).toEqual({ status: 'failed' })
    answer({ status: 'request_mismatch' })
    expect(await createCircleDraftWithinCap(db, { spaceId: 's', hostId: 'host', cap: 5, circle: { name: 'n', slug: 'n' } })).toEqual({ status: 'failed' })
    io.rpc.mockRejectedValue(new Error('offline'))
    expect(await publishCircleWithinCap(db, { circleId: 'c1', hostId: 'host', cap: 1 })).toEqual({ status: 'failed' })
  })
  it('send the request key only when it is one the database accepts', async () => {
    answer({ status: 'created', id: 'new' })
    await createCircleDraftWithinCap(db, { spaceId: 's', hostId: 'host', cap: 5, circle: { name: 'n', slug: 'n' }, requestKey: 'abc' })
    await createCircleDraftWithinCap(db, { spaceId: 's', hostId: 'host', cap: 5, circle: { name: 'n', slug: 'n' }, requestKey: ' request-0001 ' })
    expect(io.rpc.mock.calls.map((c) => c[1]._request)).toEqual([null, 'request-0001'])
  })
})

describe('publishing a Circle', () => {
  const publish = () => publishCircle({ circleId: 'c1', profileId: 'host' })
  it('counts and sets it live in one locked call, with the member\'s cap', async () => {
    answer({ status: 'published', id: 'c1' })
    expect(await publish()).toEqual({ slug: 'walkers' })
    expect(io.rpc).toHaveBeenCalledWith('circle_publish_within_cap', { _circle: 'c1', _host: 'host', _cap: 1 })
    expect(writes('circles', 'update')).toEqual([])
    expect(writes('posts', 'insert')).toHaveLength(1)
  })
  it('refuses with the plan sentence when the lock finds the place taken, and writes nothing', async () => {
    answer({ status: 'over_cap', used: 1 })
    await expect(publish()).rejects.toThrow('Join Crew to host more.')
    expect(io.calls.filter((c) => c.op !== 'select')).toEqual([])
  })
  it('a second tap that finds it already live returns the Circle and announces nothing twice', async () => {
    answer({ status: 'replayed', id: 'c1' })
    expect(await publish()).toEqual({ slug: 'walkers' })
    expect(writes('posts', 'insert')).toEqual([])
    expect(writes('circles', 'update')).toEqual([])
  })
  it('falls back to the earlier write when the function is not installed', async () => {
    answer(null, { code: 'PGRST202', message: 'not found' })
    expect(await publish()).toEqual({ slug: 'walkers' })
    expect(writes('circles', 'update').map((c) => c.row)).toEqual([{ status: 'active' }])
  })
  it('stops, with no unlocked write, when the locked call fails for another reason', async () => {
    answer(null, { code: '57014', message: 'timeout' })
    await expect(publish()).rejects.toThrow('Could not publish this Circle. Try again.')
    expect(writes('circles', 'update')).toEqual([])
  })
  it('a Host who no longer hosts it is refused by the lock\'s own read', async () => {
    answer({ status: 'not_host' })
    await expect(publish()).rejects.toThrow('Only the Host can publish this Circle.')
  })
  it('with no cap to enforce it writes as before and makes no locked call', async () => {
    io.live = false
    expect(await publish()).toEqual({ slug: 'walkers' })
    expect(io.rpc).not.toHaveBeenCalled()
    expect(writes('circles', 'update').map((c) => c.row)).toEqual([{ status: 'active' }])
  })
})

describe('creating a Circle in a Space', () => {
  const create = (requestKey?: string) => createBlankCircleDraft({ profileId: 'editor', name: 'Morning Walkers', spaceId: 'studio', requestKey })
  beforeEach(() => { io.circle = null })
  it('counts and inserts in one locked call, with the Space\'s cap and the request key', async () => {
    answer({ status: 'created', id: 'new-circle' })
    expect(await create('request-0001')).toEqual({ circleId: 'new-circle', slug: 'morning-walkers' })
    const [fn, args] = io.rpc.mock.calls[0]
    expect(fn).toBe('circle_draft_create_within_cap')
    expect(args).toMatchObject({ _space: 'studio', _host: 'editor', _cap: 5, _request: 'request-0001', _circle: { name: 'Morning Walkers', slug: 'morning-walkers' } })
    expect(writes('circles', 'insert')).toEqual([])
    expect(writes('circle_profiles', 'insert')[0].row).toMatchObject({ circle_id: 'new-circle' })
    expect(writes('memberships', 'upsert')[0].row).toMatchObject({ circle_id: 'new-circle', profile_id: 'editor' })
  })
  it('refuses when the lock finds the Space full, and writes nothing else', async () => {
    answer({ status: 'over_cap', used: 5 })
    await expect(create()).rejects.toBeInstanceOf(CircleCapacityError)
    expect(io.calls.filter((c) => c.op !== 'select')).toEqual([])
  })
  it('a retry of the same request gets the first Circle and does not overwrite what was edited since', async () => {
    answer({ status: 'replayed', id: 'first-circle' })
    expect((await create('request-0001')).circleId).toBe('first-circle')
    expect(writes('circle_profiles', 'upsert')[0].opts).toMatchObject({ onConflict: 'circle_id', ignoreDuplicates: true })
  })
  it('falls back to the earlier insert when the function is not installed', async () => {
    answer(null, { code: '42883', message: 'function does not exist' })
    expect((await create()).circleId).toBe('plain-insert')
    expect(writes('circles', 'insert')[0].row).toMatchObject({ space_id: 'studio', status: 'draft', host_id: 'editor' })
  })
  it('stops, with no unlocked insert, when the locked call fails for another reason', async () => {
    answer(null, { code: '57014', message: 'timeout' })
    await expect(create()).rejects.toThrow('Could not create this Circle. Try again.')
    expect(writes('circles', 'insert')).toEqual([])
  })
  it('a Space the caller already found full: a replay still answers, and no path writes a new row', async () => {
    const full = () => createBlankCircleDraft({ profileId: 'editor', name: 'Morning Walkers', spaceId: 'studio', requestKey: 'request-0001', spaceFull: true })
    answer({ status: 'replayed', id: 'first-circle' })
    expect((await full()).circleId).toBe('first-circle')
    for (const reply of [{ data: { status: 'over_cap', used: 5 } }, { data: null, error: { code: 'PGRST202' } }]) {
      io.calls = []; io.rpc.mockResolvedValue({ error: null, ...reply })
      await expect(full()).rejects.toBeInstanceOf(CircleCapacityError)
      expect(writes('circles', 'insert')).toEqual([])
    }
    io.spaceCap = null; io.calls = []
    await expect(full()).rejects.toBeInstanceOf(CircleCapacityError)
    expect(writes('circles', 'insert')).toEqual([])
  })
  it('a member\'s own Circle, in no Space, is not counted against any Space', async () => {
    await createBlankCircleDraft({ profileId: 'member', name: 'Mine' })
    expect(io.rpc).not.toHaveBeenCalled()
    expect(writes('circles', 'insert')).toHaveLength(1)
  })
  it('with no cap to enforce it inserts as before and makes no locked call', async () => {
    io.spaceCap = null
    await create()
    expect(io.rpc).not.toHaveBeenCalled()
    expect(writes('circles', 'insert')).toHaveLength(1)
  })
})

describe('starting a Starter in a Space (Academy)', () => {
  const start = () => remixTemplate({ templateId: 'starter', profileId: 'editor', program: { spaceId: 'studio', starterSlug: 'wildheart', resumeOnly: false } })
  beforeEach(() => { io.circle = null })
  it('counts and inserts in one locked call under the Space\'s cap', async () => {
    answer({ status: 'created', id: 'program-circle' })
    expect((await start()).circleId).toBe('program-circle')
    expect(io.rpc.mock.calls[0][1]).toMatchObject({ _space: 'studio', _host: 'editor', _cap: 5, _circle: { origin_template_id: 'starter' } })
    expect(writes('circles', 'insert')).toEqual([])
  })
  it('refuses when the lock finds the Space full', async () => {
    answer({ status: 'over_cap', used: 5 })
    await expect(start()).rejects.toBeInstanceOf(CircleCapacityError)
    expect(writes('circle_profiles', 'upsert')).toEqual([])
  })
  it('a retry converges on the first draft', async () => {
    answer({ status: 'replayed', id: 'program-circle' })
    expect((await start()).circleId).toBe('program-circle')
  })
  it('falls back to the earlier insert when the function is not installed', async () => {
    answer(null, { code: 'PGRST202', message: 'not found' })
    expect((await start()).circleId).toBe('plain-insert')
    expect(writes('circles', 'insert')).toHaveLength(1)
  })
})
