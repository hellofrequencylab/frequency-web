import { beforeEach, describe, expect, it, vi } from 'vitest'

// Moving a Circle into a Space counts against that Space's Circles (space_circles). MOCKED: the
// service-role client, both Spaces and the caller's standing on them, the plan number and the meter
// (Path A's, faked at their existing boundaries). Real: which write transferCircle makes and what it
// says for each answer of the locked call. A transfer racing a create for the last place, with real
// clients and the real lock, is in test/local-db/circles_capacity.py section 3.

const ROOT = 'root-space', STUDIO = 'studio', SECOND = 'second', CIRCLE = 'circle-1'
const FULL = 'Your plan includes this many Circles, the Space Circle among them. Every Circle you have stays. See plans to add more.'
const io = vi.hoisted(() => ({
  circle: {} as Record<string, unknown>, cap: 5 as number | null, meterOk: true, canEdit: true,
  rpc: vi.fn(), updates: [] as Array<{ table: string; patch: Record<string, unknown> }>,
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({
  rpc: io.rpc,
  from(table: string) {
    const q: Record<string, unknown> = {}
    q.select = () => q; q.eq = () => q
    q.maybeSingle = async () => ({ data: table === 'circles' ? io.circle : { id: 'someone' }, error: null })
    q.update = (patch: Record<string, unknown>) => { io.updates.push({ table, patch }); return q }
    q.then = (resolve: (v: unknown) => void) => resolve({ error: null })
    return q
  },
}) }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => 'root-space', getSpaceById: async (id: string) => ({ id }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: io.canEdit }) }))
vi.mock('@/lib/auth', () => ({ isPlatformStaff: async () => false }))
vi.mock('@/lib/spaces/tier-circle', () => ({ tierLinksForCircle: async () => ({ ok: true, tiers: [] }) }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => true }))
vi.mock('@/lib/pricing/space-allowance', () => ({ spaceAllowanceVerdict: async () => ({ enforced: io.cap !== null, allowance: io.cap }) }))
vi.mock('@/lib/spaces/counted-meters', () => ({ checkSpaceCircleMeter: async () => (io.meterOk ? { ok: true } : { ok: false, error: 'Your plan includes this many Circles, the Space Circle among them. Every Circle you have stays. See plans to add more.' }) }))

import { transferCircle } from './transfer'

const intoStudio = () => transferCircle(CIRCLE, { kind: 'space', spaceId: STUDIO }, 'me')
const circleWrites = () => io.updates.filter((u) => u.table === 'circles')
const answer = (data: unknown, error: unknown = null) => io.rpc.mockResolvedValue({ data, error })

beforeEach(() => {
  io.circle = { id: CIRCLE, slug: 'walkers', host_id: 'me', space_id: ROOT, status: 'active' }
  io.cap = 5; io.meterOk = true; io.canEdit = true; io.updates = []; io.rpc.mockReset()
})

describe('moving a Circle into a Space', () => {
  it('counts and moves in one locked call, with the destination\'s cap and the Space it was read in', async () => {
    answer({ status: 'attached' })
    expect(await intoStudio()).toEqual({ ok: true, reason: '', slug: 'walkers' })
    expect(io.rpc).toHaveBeenCalledWith('circle_attach_within_cap', { _circle: CIRCLE, _space: STUDIO, _from: ROOT, _cap: 5 })
    expect(circleWrites()).toEqual([])
    expect(io.updates).toEqual([{ table: 'events', patch: { space_id: STUDIO } }])
  })
  it('a full Space refuses in the meter\'s own words, and nothing moves, events included', async () => {
    answer({ status: 'over_cap', used: 5 }); io.meterOk = false
    expect(await intoStudio()).toEqual({ ok: false, reason: FULL, slug: 'walkers' })
    expect(io.updates).toEqual([])
  })
  it('and in a plain sentence when the meter cannot say why', async () => {
    answer({ status: 'over_cap', used: 5 })
    expect((await intoStudio()).reason).toBe('This Space has every Circle its plan includes. Every Circle you have stays. See plans to add more.')
  })
  it('a retry that finds it already there succeeds without a second write', async () => {
    answer({ status: 'replayed' })
    expect((await intoStudio()).ok).toBe(true)
    expect(circleWrites()).toEqual([])
  })
  it.each(['moved', 'not_found'])('a Circle that is %s since it was read is not moved', async (status) => {
    answer({ status })
    expect(await intoStudio()).toEqual({ ok: false, reason: 'Could not move that circle. Please try again.', slug: 'walkers' })
    expect(io.updates).toEqual([])
  })
  it('stops, with no unlocked write, when the locked call fails for another reason', async () => {
    answer(null, { code: '57014', message: 'timeout' })
    expect((await intoStudio()).ok).toBe(false)
    expect(io.updates).toEqual([])
  })

  describe('when the function is not installed', () => {
    beforeEach(() => answer(null, { code: 'PGRST202', message: 'not found' }))
    it('asks the meter, then makes the earlier write', async () => {
      expect((await intoStudio()).ok).toBe(true)
      expect(circleWrites()).toEqual([{ table: 'circles', patch: { space_id: STUDIO } }])
    })
    it('a full Space is still refused, with the same sentence', async () => {
      io.meterOk = false
      expect(await intoStudio()).toEqual({ ok: false, reason: FULL, slug: 'walkers' })
      expect(io.updates).toEqual([])
    })
    it('an archived Circle is not counted, so a full Space still takes it', async () => {
      io.meterOk = false; io.circle.status = 'archived'
      expect((await intoStudio()).ok).toBe(true)
    })
  })

  it('with no cap to enforce it writes as before and makes no locked call', async () => {
    io.cap = null
    expect((await intoStudio()).ok).toBe(true)
    expect(io.rpc).not.toHaveBeenCalled()
    expect(circleWrites()).toHaveLength(1)
  })
  it('taking a Space\'s Circle as your own is not counted against any Space', async () => {
    io.circle.space_id = SECOND
    expect((await transferCircle(CIRCLE, { kind: 'person', profileId: 'me' }, 'me')).ok).toBe(true)
    expect(io.rpc).not.toHaveBeenCalled()
    expect(circleWrites()).toEqual([{ table: 'circles', patch: { space_id: ROOT, host_id: 'me' } }])
  })
  it('someone who does not run the destination Space never reaches the count or the write', async () => {
    io.canEdit = false; io.circle.host_id = 'someone-else'
    expect((await intoStudio()).ok).toBe(false)
    expect(io.rpc).not.toHaveBeenCalled()
    expect(io.updates).toEqual([])
  })
})
