import { describe, it, expect, vi, beforeEach } from 'vitest'

// removeCircleMember / readmitCircleMember: the gate, tested at the action rather than the button.
// Mocked client: the database call itself is proven on real Postgres in
// test/local-db/circles_removal.py (atomic, safe to repeat, races, every way back in refused).

type Row = Record<string, unknown>
let tables: Record<string, Row[]> = {}
let rpcs: Array<{ fn: string; args: Row }> = []
let rpcResult: { data: unknown; error: { message: string } | null } = { data: null, error: null }

function builder(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  const api = {
    select() { return api },
    eq(col: string, val: unknown) { filters.push((r) => r[col] === val); return api },
    async maybeSingle() { return { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r)))[0] ?? null, error: null } },
  }
  return api
}

const mocks = vi.hoisted(() => ({
  me: vi.fn<() => Promise<string | null>>(),
  caps: vi.fn<() => Promise<Set<string>>>(),
  audit: vi.fn(async () => {}),
  revalidatePath: vi.fn(),
  promote: vi.fn(async () => null as null | Row),
  notify: vi.fn(async () => {}),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => builder(t),
    rpc: async (fn: string, args: Row) => { rpcs.push({ fn, args }); return rpcResult },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: mocks.me }))
vi.mock('@/lib/core/load-capabilities', () => ({ getCircleCapabilities: mocks.caps }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: mocks.audit }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))
vi.mock('@/lib/events/capacity', () => ({ promoteFromWaitlist: mocks.promote }))
vi.mock('@/lib/events/waitlist-notify', () => ({ notifyPromotedSeat: mocks.notify }))

import { removeCircleMember, readmitCircleMember } from './actions'

const CIRCLE = 'circle-1'
const HOST = 'p-host'
const MOD = 'p-mod'
const ADMIN = 'p-admin'
const MEMBER = 'p-member'
const removeCalls = () => rpcs.filter((r) => r.fn === 'remove_circle_member')

beforeEach(() => {
  vi.clearAllMocks()
  rpcs = []
  rpcResult = { data: { outcome: 'removed', freed_event_ids: [] }, error: null }
  tables = {
    circles: [{ id: CIRCLE, slug: 'tuesday-walk', host_id: HOST }],
    memberships: [
      { id: 'm-mod', circle_id: CIRCLE, profile_id: MOD, volunteer_role: 'host' },
      { id: 'm-admin', circle_id: CIRCLE, profile_id: ADMIN, volunteer_role: 'guide' },
      { id: 'm-member', circle_id: CIRCLE, profile_id: MEMBER, volunteer_role: null },
    ],
  }
  mocks.me.mockResolvedValue(HOST)
  mocks.caps.mockResolvedValue(new Set(['circle.moderate', 'circle.manageRoles']))
})

describe('removeCircleMember: who may remove whom', () => {
  it('the Host removes a member through the one database call, and it is audited', async () => {
    expect(await removeCircleMember(CIRCLE, MEMBER)).toEqual({ data: { alreadyRemoved: false } })
    expect(removeCalls()).toEqual([{ fn: 'remove_circle_member', args: { p_circle_id: CIRCLE, p_profile_id: MEMBER, p_removed_by: HOST } }])
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: 'circle.member.removed', targetId: CIRCLE }))
  })

  it('a Moderator removes a plain member', async () => {
    mocks.me.mockResolvedValue(MOD)
    mocks.caps.mockResolvedValue(new Set(['circle.moderate']))
    expect(await removeCircleMember(CIRCLE, MEMBER)).toHaveProperty('data')
  })

  it.each([ADMIN, MOD])('a Moderator cannot remove an Admin or a Moderator (%s)', async (target) => {
    mocks.me.mockResolvedValue('p-other-mod')
    mocks.caps.mockResolvedValue(new Set(['circle.moderate']))
    expect(await removeCircleMember(CIRCLE, target)).toEqual({ error: 'Only the Host removes an Admin or a Moderator.' })
    expect(removeCalls()).toHaveLength(0)
  })

  it('a plain member, or someone whose role was taken away a moment ago, cannot remove anyone', async () => {
    mocks.me.mockResolvedValue(MOD)
    mocks.caps.mockResolvedValue(new Set())
    expect(await removeCircleMember(CIRCLE, MEMBER)).toHaveProperty('error')
    expect(removeCalls()).toHaveLength(0)
  })

  it('nobody removes the Host, and nobody removes themselves here', async () => {
    expect(await removeCircleMember(CIRCLE, HOST)).toHaveProperty('error')
    mocks.me.mockResolvedValue(MOD)
    expect(await removeCircleMember(CIRCLE, MOD)).toEqual({ error: 'To step out yourself, use Leave circle.' })
    expect(removeCalls()).toHaveLength(0)
  })

  it('signed out, or a circle id that does not exist, writes nothing', async () => {
    mocks.me.mockResolvedValue(null)
    expect(await removeCircleMember(CIRCLE, MEMBER)).toHaveProperty('error')
    mocks.me.mockResolvedValue(HOST)
    expect(await removeCircleMember('circle-elsewhere', MEMBER)).toEqual({ error: 'Circle not found.' })
    expect(removeCalls()).toHaveLength(0)
  })
})

describe('removeCircleMember: what happens after', () => {
  it('asking twice is safe and says it was already done, without a second audit line', async () => {
    rpcResult = { data: { outcome: 'already_removed' }, error: null }
    expect(await removeCircleMember(CIRCLE, MEMBER)).toEqual({ data: { alreadyRemoved: true } })
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  it('a seat they gave up goes to the next person waiting, who is told', async () => {
    rpcResult = { data: { outcome: 'removed', freed_event_ids: ['ev-1', 'ev-2'] }, error: null }
    mocks.promote.mockResolvedValueOnce({ rsvpId: 'r-9', profileId: 'p-waiting', guestEmail: null }).mockResolvedValueOnce(null)
    await removeCircleMember(CIRCLE, MEMBER)
    expect(mocks.promote.mock.calls).toEqual([['ev-1'], ['ev-2']])
    expect(mocks.notify).toHaveBeenCalledTimes(1)
  })

  it('someone who is not in the circle is reported, not barred', async () => {
    rpcResult = { data: { outcome: 'not_member' }, error: null }
    expect(await removeCircleMember(CIRCLE, 'p-stranger')).toEqual({ error: 'That person is not in this circle.' })
  })

  it('a failed database call is a plain retry message', async () => {
    rpcResult = { data: null, error: { message: 'boom' } }
    expect(await removeCircleMember(CIRCLE, MEMBER)).toEqual({ error: "Couldn't remove them. Try again." })
  })
})

describe('readmitCircleMember', () => {
  it('a moderator lets someone back in; it adds nobody', async () => {
    mocks.caps.mockResolvedValue(new Set(['circle.moderate']))
    expect(await readmitCircleMember(CIRCLE, MEMBER)).toEqual({ data: undefined })
    expect(rpcs).toEqual([{ fn: 'readmit_circle_member', args: { p_circle_id: CIRCLE, p_profile_id: MEMBER } }])
  })
  it('a plain member cannot', async () => {
    mocks.caps.mockResolvedValue(new Set())
    expect(await readmitCircleMember(CIRCLE, MEMBER)).toHaveProperty('error')
    expect(rpcs).toHaveLength(0)
  })
})
