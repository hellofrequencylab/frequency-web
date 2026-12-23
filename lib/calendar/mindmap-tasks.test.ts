import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the session, the Space row, the Team seat row and the hand-off store (an in-memory stand-in
// that keeps one to-do per key, as receive_mindmap_task does under its lock). The decision about who
// may write is the REAL getCurrentTeamAccess with the real role rules. Every name is invented.
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
type Space = { id: string; name: string; status: string; ownerProfileId: string; featureRoles?: Record<string, string>; entitlements?: Record<string, boolean> }
const world = vi.hoisted(() => ({
  me: 'member' as string | null,
  spaces: {} as Record<string, { id: string; name: string; status: string; ownerProfileId: string; featureRoles?: Record<string, string>; entitlements?: Record<string, boolean> }>,
  seats: {} as Record<string, { status: string; role: string } | undefined>,
  tasks: new Map<string, { taskId: string; spaceId: string; profileId: string; title: string; open: boolean }>(),
  store: 'ok' as 'ok' | 'absent' | 'failed',
  seatReads: 0,
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => world.me }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => world.spaces[id] ?? null }))
vi.mock('@/lib/spaces/membership', async () => ({
  ...await vi.importActual<typeof import('@/lib/spaces/membership-core')>('@/lib/spaces/membership-core'),
  readSpaceMembershipFresh: async (space: string, profile: string) => { world.seatReads++; return world.seats[space + ':' + profile] ?? null },
}))
vi.mock('@/lib/spaces/operated', () => ({
  listSeatedSpaces: async () => Object.values(world.spaces).filter(s => s.status === 'active').map(s => ({ id: s.id, slug: s.name, name: s.name, timeZone: null, team: true })),
}))
vi.mock('@/lib/crm/tasks', () => ({
  receiveMindmapTaskRow: async (input: { key: string; profileId: string; spaceId: string; title: string }) => {
    if (world.store !== 'ok') return { status: world.store }
    const known = world.tasks.get(input.key)
    if (known) return known.profileId === input.profileId ? { status: 'duplicate', taskId: known.taskId } : { status: 'refused' }
    const taskId = 'task-' + (world.tasks.size + 1)
    world.tasks.set(input.key, { taskId, spaceId: input.spaceId, profileId: input.profileId, title: input.title, open: true })
    return { status: 'created', taskId }
  },
  getMindmapHandoff: async (key: string) => {
    if (world.store === 'failed') return 'failed'
    const t = world.tasks.get(key)
    return t ? { key, taskId: t.taskId, spaceId: t.spaceId, profileId: t.profileId, sourceRef: 'ref', detachedAt: null } : null
  },
  removeMindmapTaskRow: async (key: string, profileId: string) => {
    const t = world.tasks.get(key)
    if (!t || t.profileId !== profileId) return 'missing'
    if (!t.open) return 'kept'
    world.tasks.delete(key)
    return 'removed'
  },
}))

import { calendarTaskReceiver, listTaskSpaces, removeSentTask } from './mindmap-tasks'

const key = (n: number) => String(n).repeat(64).slice(0, 64).replace(/[^a-f0-9]/g, 'a')
const proposal = (n = 1, title = 'Call the venue') => ({
  version: 1 as const, key: key(n), title,
  source: { app: 'mindmap-studio' as const, ref: 'mindmap-studio:44444444-4444-4444-8444-444444444444:n' + n },
})
const space = (id: string, name: string, over: Partial<Space> = {}): Space => ({ id, name, status: 'active', ownerProfileId: 'someone-else', ...over })
const seat = (spaceId: string, role: string, status = 'active', who = 'member') => { world.seats[spaceId + ':' + who] = { status, role } }

beforeEach(() => {
  world.me = 'member'
  world.spaces = { [A]: space(A, 'Sample Studio'), [B]: space(B, 'Second Studio') }
  world.seats = {}
  world.tasks = new Map()
  world.store = 'ok'
  world.seatReads = 0
  seat(A, 'editor')
  seat(B, 'admin')
})

describe('a to-do from a mind map lands in the Space the member chose', () => {
  it('creates one to-do in the chosen Space, stamped with the signed-in member', async () => {
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toEqual({ status: 'created', taskId: 'task-1' })
    expect([...world.tasks.values()]).toEqual([{ taskId: 'task-1', spaceId: A, profileId: 'member', title: 'Call the venue', open: true }])
  })

  it('a retry, a second tab and a different Space choice all get the first to-do back', async () => {
    const first = await calendarTaskReceiver(proposal(), { spaceId: A })
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toEqual({ status: 'duplicate', taskId: 'task-1' })
    expect(await calendarTaskReceiver(proposal(1, 'Reworded'), { spaceId: B })).toEqual({ status: 'duplicate', taskId: 'task-1' })
    const both = await Promise.all([calendarTaskReceiver(proposal(2), { spaceId: A }), calendarTaskReceiver(proposal(2), { spaceId: A })])
    expect(both.map(r => r.status).sort()).toEqual(['created', 'duplicate'])
    expect(first).toMatchObject({ status: 'created' })
    expect(world.tasks.size).toBe(2)
    expect(world.tasks.get(key(1))?.spaceId).toBe(A)
  })

  it('never guesses a Space: no choice, an empty choice or a malformed id creates nothing', async () => {
    for (const destination of [undefined, {}, { spaceId: null }, { spaceId: '' }, { spaceId: 'sample-studio' }, { spaceId: A + '0' }]) {
      expect(await calendarTaskReceiver(proposal(), destination)).toEqual({ status: 'refused', reason: 'space' })
    }
    expect(world.tasks.size).toBe(0)
  })

  it('refuses a suspended or archived Space, a Space that is not there, and a signed-out caller', async () => {
    for (const status of ['suspended', 'archived']) {
      world.spaces[A] = space(A, 'Sample Studio', { status })
      expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toEqual({ status: 'refused', reason: 'space' })
    }
    expect(await calendarTaskReceiver(proposal(), { spaceId: C })).toEqual({ status: 'refused', reason: 'space' })
    world.me = null
    expect(await calendarTaskReceiver(proposal(), { spaceId: B })).toEqual({ status: 'refused', reason: 'space' })
    expect(world.tasks.size).toBe(0)
  })

  it('refuses without a direct Team seat that reaches Calendar', async () => {
    delete world.seats[A + ':member']
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toMatchObject({ status: 'refused' })
    for (const status of ['invited', 'suspended']) {
      seat(A, 'admin', status)
      expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toMatchObject({ status: 'refused' })
    }
    // A viewer seat is on the Team but below Calendar's default role.
    seat(A, 'viewer')
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toMatchObject({ status: 'refused' })
    // A Space that raised Calendar to admins only turns an editor away.
    seat(A, 'editor')
    world.spaces[A] = space(A, 'Sample Studio', { featureRoles: { events: 'admin' } })
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toMatchObject({ status: 'refused' })
    // A Space that switched Calendar off turns everyone away.
    world.spaces[B] = space(B, 'Second Studio', { entitlements: { events: false } })
    expect(await calendarTaskReceiver(proposal(), { spaceId: B })).toMatchObject({ status: 'refused' })
    expect(world.tasks.size).toBe(0)
  })

  it('lets the owner send without a seat row', async () => {
    world.spaces[C] = space(C, 'Owned Studio', { ownerProfileId: 'member' })
    expect(await calendarTaskReceiver(proposal(), { spaceId: C })).toMatchObject({ status: 'created' })
  })

  it('re-reads the seat on every write: a seat removed between two sends refuses the second, even a repeat', async () => {
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toMatchObject({ status: 'created' })
    const reads = world.seatReads
    delete world.seats[A + ':member']
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toEqual({ status: 'refused', reason: 'space' })
    expect(await calendarTaskReceiver(proposal(2), { spaceId: A })).toEqual({ status: 'refused', reason: 'space' })
    expect(world.seatReads).toBe(reads + 2)
    expect(world.tasks.size).toBe(1)
  })

  it('answers held when the hand-off table is not installed, and throws on any other store failure', async () => {
    world.store = 'absent'
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toEqual({ status: 'held' })
    world.store = 'failed'
    await expect(calendarTaskReceiver(proposal(), { spaceId: A })).rejects.toThrow()
    expect(world.tasks.size).toBe(0)
  })

  it('refuses a key that another member already used', async () => {
    world.tasks.set(key(1), { taskId: 'task-9', spaceId: A, profileId: 'someone-else', title: 'Theirs', open: true })
    expect(await calendarTaskReceiver(proposal(), { spaceId: A })).toEqual({ status: 'refused', reason: 'space' })
  })
})

describe('the Spaces a member is offered', () => {
  it('lists only Spaces where the same check as the write passes', async () => {
    world.spaces[C] = space(C, 'Viewer Only')
    seat(C, 'viewer')
    expect(await listTaskSpaces()).toEqual([{ id: A, name: 'Sample Studio' }, { id: B, name: 'Second Studio' }])
    delete world.seats[B + ':member']
    expect(await listTaskSpaces()).toEqual([{ id: A, name: 'Sample Studio' }])
    world.me = null
    expect(await listTaskSpaces()).toEqual([])
  })
})

describe('undo', () => {
  it('removes the sender\'s own open to-do once, and a repeat finds nothing', async () => {
    await calendarTaskReceiver(proposal(), { spaceId: A })
    expect(await removeSentTask(key(1))).toBe('removed')
    expect(world.tasks.size).toBe(0)
    expect(await removeSentTask(key(1))).toBe('missing')
    // The branch can be sent again afterwards, and that is a new to-do.
    expect(await calendarTaskReceiver(proposal(), { spaceId: B })).toMatchObject({ status: 'created' })
  })

  it('keeps a to-do the team already finished, and leaves another member\'s alone', async () => {
    await calendarTaskReceiver(proposal(), { spaceId: A })
    world.tasks.get(key(1))!.open = false
    expect(await removeSentTask(key(1))).toBe('kept')
    world.tasks.set(key(2), { taskId: 'task-9', spaceId: A, profileId: 'someone-else', title: 'Theirs', open: true })
    expect(await removeSentTask(key(2))).toBe('missing')
    expect(await removeSentTask('not-a-key')).toBe('missing')
    expect(world.tasks.size).toBe(2)
  })

  it('refuses once the sender has lost Calendar access on that Space, or is signed out', async () => {
    await calendarTaskReceiver(proposal(), { spaceId: A })
    delete world.seats[A + ':member']
    expect(await removeSentTask(key(1))).toBe('refused')
    world.spaces[A] = space(A, 'Sample Studio', { status: 'suspended' })
    seat(A, 'admin')
    expect(await removeSentTask(key(1))).toBe('refused')
    world.me = null
    expect(await removeSentTask(key(1))).toBe('refused')
    expect(world.tasks.size).toBe(1)
  })
})
