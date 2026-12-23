import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const m = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, route: vi.fn(), membership: vi.fn(), jobs: [] as Promise<unknown>[] }))
vi.mock('server-only', () => ({}))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), cache: (fn: unknown) => fn }))
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => { m.jobs.push(work()) } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'owner' }))
vi.mock('@/lib/blocking', () => ({ isBlockedBetween: async () => false }))
vi.mock('@/lib/notifications/router', () => ({ routeNotification: m.route }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => null }))
vi.mock('@/lib/spaces/seats', () => ({ checkSeatForOperatorInvite: async () => ({ allowed: true }), operatorRoleConsumesSeat: () => false }))
vi.mock('@/lib/spaces/membership', () => ({
  getSpaceMembership: m.membership, readSpaceMembershipFresh: m.membership, addSpaceMember: async () => ({ id: 'seat' }), updateSpaceMemberRole: async () => true,
}))
vi.mock('@/lib/events/store', () => ({ listSpaceCalendarEvents: async (id: string) => m.tables.events.filter(e => e.space_id === id) }))
// A small table that really stores rows, so replays and reversals run through the store's own conditional writes.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const keep: ((r: Row) => boolean)[] = []
  let write: (() => Row[]) | null = null
  const all = () => (m.tables[table] ??= [])
  const run = () => write ? write() : all().filter(r => keep.every(k => k(r)))
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (k: string, v: unknown) => { keep.push(r => r[k] === v); return q },
    neq: (k: string, v: unknown) => { keep.push(r => r[k] !== v); return q },
    in: (k: string, vs: unknown[]) => { keep.push(r => vs.includes(r[k])); return q },
    update: (patch: Row) => { write = () => all().filter(r => keep.every(k => k(r))).map(r => Object.assign(r, patch)); return q },
    delete: () => { write = () => { const gone = all().filter(r => keep.every(k => k(r))); m.tables[table] = all().filter(r => !gone.includes(r)); return gone }; return q },
    upsert: (row: Row) => { write = () => { if (all().some(r => r.event_id === row.event_id && r.parent_space_id === row.parent_space_id)) return []; all().push(row); return [row] }; return q },
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
  }
  return q
} }) }))
const { scheduleNetworkEventWaitingNotice } = await import('./chapter-notices')
const { approveNetworkEvent, setChapterLeader } = await import('./network-tools-actions')
const { clearEventDecisions, loadChaptersArea, readToolsSpace } = await import('./network-tools-store')

const settle = async () => { await Promise.all(m.jobs) }
const sent = () => m.route.mock.calls.map(([, to, ctx]) => ({ to: to.profileId, type: ctx.type, screen: ctx.referenceType, ref: ctx.referenceId }))
const space = (id: string, extra: Row = {}) => ({ id, slug: id, name: id, plan: 'free', status: 'active', type: 'business', parent_id: 'net', owner_profile_id: 'owner', ...extra })
const event = (extra: Row = {}) => ({ id: 'e', slug: 'picnic', title: 'Picnic', status: 'published', visibility: 'public', starts_at: '2099-01-01T10:00:00Z', removed_at: null, is_cancelled: false, space_id: 'lake', host_space_id: null, host_id: 'leader', posted_by_profile_id: null, ...extra })
beforeEach(() => {
  vi.clearAllMocks()
  m.jobs = []
  m.membership.mockResolvedValue({ role: 'admin', status: 'active' })
  m.tables = {
    spaces: [space('net', { plan: 'network', parent_id: null }), space('lake'), space('solo', { parent_id: null })],
    network_central_admins: [{ parent_space_id: 'net', profile_id: 'central' }],
    network_event_approvals: [], events: [event()], profiles: [], space_members: [],
  }
})

describe('an event waiting for approval', () => {
  it('rings the owner and the central admins, on the queue, never the person who added it', async () => {
    scheduleNetworkEventWaitingNotice('e', 'leader'); await settle()
    expect(sent()).toEqual(['owner', 'central'].map(to => ({ to, type: 'network_event_waiting', screen: 'space_chapters', ref: 'net' })))
    m.route.mockClear()
    scheduleNetworkEventWaitingNotice('e', 'central'); await settle()
    expect(sent().map(n => n.to)).toEqual(['owner'])
  })
  it('skips a central admin who is no longer an admin of the Network', async () => {
    m.membership.mockResolvedValue({ role: 'admin', status: 'suspended' })
    scheduleNetworkEventWaitingNotice('e', 'leader'); await settle()
    expect(sent().map(n => n.to)).toEqual(['owner'])
  })
  it('stays quiet off a chapter, for a private, past or already decided event', async () => {
    for (const extra of [{ space_id: 'solo' }, { visibility: 'private' }, { status: 'draft' }, { starts_at: '2001-01-01T00:00:00Z' }, { host_space_id: 'net' }]) {
      m.tables.events = [event(extra)]
      scheduleNetworkEventWaitingNotice('e', 'leader')
    }
    await settle()
    m.tables.events = [event()]
    m.tables.network_event_approvals = [{ parent_space_id: 'net', event_id: 'e', status: 'declined' }]
    scheduleNetworkEventWaitingNotice('e', 'leader'); await settle()
    expect(m.route).not.toHaveBeenCalled()
  })
})

describe('the decision', () => {
  it('tells the host once, not on a replay, and again when it is turned around', async () => {
    for (const decision of ['approved', 'approved', 'declined'] as const) {
      expect(await approveNetworkEvent('net', 'lake', 'e', decision)).toEqual({ data: undefined })
    }
    await settle()
    expect(sent()).toEqual(['approved', 'declined'].map(d => ({ to: 'leader', type: `network_event_${d}`, screen: 'network_event', ref: 'e' })))
    expect(m.tables.network_event_approvals).toMatchObject([{ event_id: 'e', status: 'declined' }])
  })
  it('leaves the queue but stays listed where it can be reversed', async () => {
    const parent = (await readToolsSpace('net'))!
    expect((await loadChaptersArea(parent)).pending.map(e => e.id)).toEqual(['e'])
    await approveNetworkEvent('net', 'lake', 'e', 'declined')
    const area = await loadChaptersArea(parent)
    expect(area.pending).toEqual([])
    expect(area.decided).toMatchObject([{ id: 'e', decision: 'declined', chapterId: 'lake' }])
  })
  it('says whether an edit really forgot a decision', async () => {
    expect(await clearEventDecisions('e')).toBe('none')
    await approveNetworkEvent('net', 'lake', 'e', 'approved')
    expect(await clearEventDecisions('e')).toBe('cleared')
  })
})

it('tells a new leader once, on the chapter they now run', async () => {
  m.membership.mockResolvedValueOnce({ role: 'viewer', status: 'active' }).mockResolvedValueOnce({ role: 'viewer', status: 'active' })
  expect(await setChapterLeader('net', 'lake', 'person', true)).toEqual({ data: undefined })
  expect(await setChapterLeader('net', 'lake', 'person', true)).toEqual({ data: undefined })
  await settle()
  expect(sent()).toEqual([{ to: 'person', type: 'chapter_leader', screen: 'space_console', ref: 'lake' }])
})
