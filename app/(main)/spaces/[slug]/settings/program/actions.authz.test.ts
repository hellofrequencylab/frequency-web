import { beforeEach, describe, expect, it, vi } from 'vitest'

// The four Program settings actions, called directly the way a crafted POST would call them.
// An editor of another Space, an editor of this Space (Program is an admin tool) and an admin whose
// seat was removed or suspended must be refused before anything is written.
//
// MOCKED: the signed-in member, the Space lookup and the data layer (lib/channels/programs.ts,
// whose own ownership checks are covered in lib/channels/programs.test.ts). The role rules are the
// real ones: lib/spaces/entitlements.ts, lib/spaces/membership.ts and lib/spaces/function-access.ts
// read seats from an in-memory space_members table, so deleting a row is what revokes someone.
// The paid `program` entitlement is Path A's: it is faked where the app reads it, on the Space row.

type Row = Record<string, unknown>
const io = vi.hoisted(() => ({
  caller: null as null | { id: string; webRole: string },
  seats: [] as Row[],
  spaces: {} as Record<string, Row>,
  create: vi.fn(), update: vi.fn(), pause: vi.fn(), refresh: vi.fn(),
  circles: vi.fn(), plan: vi.fn(), transition: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const filters: Array<[string, unknown]> = []
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => { filters.push([c, v]); return q },
        async maybeSingle() {
          if (table !== 'space_members') return { data: null, error: null }
          return { data: io.seats.find((r) => filters.every(([c, v]) => r[c] === v)) ?? null, error: null }
        },
      }
      return q
    },
  }),
}))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => false }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => io.caller?.id ?? null, getCallerProfile: async () => io.caller, isPlatformStaff: async () => false }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => io.spaces[slug] ?? null,
  getSpaceById: async (id: string) => {
    const row = Object.values(io.spaces).find((s) => s.id === id)
    return row ? { status: 'active', ...row } : null
  },
}))
vi.mock('@/lib/circles/store', () => ({ listCirclesForSpace: io.circles }))
vi.mock('@/lib/channels/programs', () => ({
  createSpaceProgram: io.create, updateSpaceProgram: io.update, setProgramPaused: io.pause, refreshProgramBlueprint: io.refresh,
}))
vi.mock('@/lib/calendar/plans-store', () => ({ getSpacePlan: io.plan, transitionSpacePlanRows: io.transition }))
vi.mock('@/lib/log', () => ({ log: { error: vi.fn(), warn: vi.fn() }, briefError: () => '' }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`) } }))

import { createSpaceProgramAction, refreshProgramBlueprintAction, setProgramPausedAction, updateSpaceProgramAction } from './actions'

const NORTH = 'space-north'
const SOUTH = 'space-south'
const CHANNEL_NORTH = 'channel-north'
const DENIED = (slug: string) => `redirect:/spaces/${slug}/settings/program?error=denied`

const seat = (profileId: string, spaceId: string, role: string, status = 'active') =>
  io.seats.push({ id: `${profileId}:${spaceId}`, space_id: spaceId, profile_id: profileId, role, status, invited_by: null, created_at: '2026-01-01' })
const signIn = (id: string) => { io.caller = { id, webRole: 'none' } }
const form = (fields: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

/** Every Program write a manager can make, aimed at one Space's settings. */
const writes = (slug: string) => [
  ['create', () => createSpaceProgramAction(slug, null, form({ name: 'Sample Method', oneLiner: 'An invented line', sourceCircleId: 'circle-1' }))],
  ['edit', () => updateSpaceProgramAction(slug, CHANNEL_NORTH, form({ name: 'Renamed', oneLiner: 'An invented line' }))],
  ['refresh the blueprint', () => refreshProgramBlueprintAction(slug, CHANNEL_NORTH, form({ sourceCircleId: 'circle-1' }))],
  ['pause', () => setProgramPausedAction(slug, CHANNEL_NORTH, true, new FormData())],
] as const
const nothingWritten = () => {
  for (const fn of [io.create, io.update, io.pause, io.refresh, io.transition]) expect(fn).not.toHaveBeenCalled()
}

beforeEach(() => {
  io.seats = []
  io.spaces = {
    north: { id: NORTH, slug: 'north', name: 'Sample Studio North', ownerProfileId: 'north-owner', entitlements: {} },
    south: { id: SOUTH, slug: 'south', name: 'Sample Studio South', ownerProfileId: 'south-owner', entitlements: {} },
  }
  seat('north-admin', NORTH, 'admin')
  seat('north-editor', NORTH, 'editor')
  seat('south-admin', SOUTH, 'admin')
  for (const fn of [io.create, io.update, io.pause, io.refresh, io.circles, io.plan, io.transition]) fn.mockReset()
  io.circles.mockResolvedValue([{ id: 'circle-1', status: 'active' }])
  io.create.mockResolvedValue({ channelId: CHANNEL_NORTH, channelSlug: 'sample-method', templateId: 't' })
  io.caller = null
})

describe('who the server lets manage a Space’s Program', () => {
  it.each([
    ['an admin of a different Space', () => signIn('south-admin')],
    ['an editor of this Space, because Program is an admin tool', () => signIn('north-editor')],
    ['a member with no seat', () => signIn('local-member')],
    ['a signed-out visitor', () => { io.caller = null }],
    ['an admin whose seat was removed', () => { signIn('north-admin'); io.seats = io.seats.filter((r) => r.profile_id !== 'north-admin') }],
    ['an admin whose seat was suspended', () => { signIn('north-admin'); io.seats.find((r) => r.profile_id === 'north-admin')!.status = 'suspended' }],
    ['an admin whose seat was lowered to editor', () => { signIn('north-admin'); io.seats.find((r) => r.profile_id === 'north-admin')!.role = 'editor' }],
    ['an invited admin who has not accepted', () => { signIn('north-admin'); io.seats.find((r) => r.profile_id === 'north-admin')!.status = 'invited' }],
  ])('refuses %s on every write', async (_who, arrange) => {
    arrange()
    for (const [, run] of writes('north')) await expect(run()).rejects.toThrow(DENIED('north'))
    nothingWritten()
    expect(io.circles).not.toHaveBeenCalled()
  })

  it('refuses this Space’s admin when Program is switched off for the Space', async () => {
    signIn('north-admin')
    io.spaces.north.entitlements = { program: false }
    for (const [, run] of writes('north')) await expect(run()).rejects.toThrow(DENIED('north'))
    nothingWritten()
  })

  it('refuses a Space that does not exist or that the caller cannot see', async () => {
    signIn('north-admin')
    for (const [, run] of writes('nowhere')) await expect(run()).rejects.toThrow(DENIED('nowhere'))
    nothingWritten()
  })

  it.each([['the admin', 'north-admin'], ['the owner', 'north-owner']])('lets %s of the Space make every write, scoped to that Space', async (_who, id) => {
    signIn(id)
    const [create, edit, refresh, pause] = writes('north').map(([, run]) => run)
    await expect(create()).rejects.toThrow('redirect:/channels/sample-method')
    await expect(edit()).rejects.toThrow('redirect:/spaces/north/settings/program?saved=1')
    await expect(refresh()).rejects.toThrow('redirect:/spaces/north/settings/program?saved=1')
    await expect(pause()).rejects.toThrow('redirect:/spaces/north/settings/program?saved=1')
    expect(io.create).toHaveBeenCalledWith(expect.objectContaining({ spaceId: NORTH, profileId: id, sourceCircleId: 'circle-1', spacePlanId: null }))
    expect(io.update).toHaveBeenCalledWith(expect.objectContaining({ spaceId: NORTH, profileId: id, channelId: CHANNEL_NORTH }))
    expect(io.refresh).toHaveBeenCalledWith(expect.objectContaining({ spaceId: NORTH, channelId: CHANNEL_NORTH }))
    expect(io.pause).toHaveBeenCalledWith(expect.objectContaining({ spaceId: NORTH, channelId: CHANNEL_NORTH, paused: true }))
  })

  it('passes the caller’s own Space to the data layer when they post another Space’s Program id', async () => {
    signIn('south-admin')
    io.update.mockRejectedValue(new Error('That Program belongs to a different Space.')) // what the data layer answers
    await expect(updateSpaceProgramAction('south', CHANNEL_NORTH, form({ name: 'Taken over', oneLiner: 'An invented line' })))
      .rejects.toThrow('redirect:/spaces/south/settings/program?error=failed')
    expect(io.update).toHaveBeenCalledWith(expect.objectContaining({ spaceId: SOUTH, channelId: CHANNEL_NORTH }))
  })

  it('takes the blueprint only from the Space’s own live Circles', async () => {
    signIn('north-admin')
    io.circles.mockResolvedValue([{ id: 'circle-1', status: 'draft' }, { id: 'circle-2', status: 'archived' }])
    await expect(createSpaceProgramAction('north', null, form({ name: 'Sample Method', oneLiner: 'An invented line', sourceCircleId: 'circle-1' })))
      .rejects.toThrow('redirect:/spaces/north/settings/program?error=circle')
    await expect(refreshProgramBlueprintAction('north', CHANNEL_NORTH, form({ sourceCircleId: 'circle-from-another-space' })))
      .rejects.toThrow('redirect:/spaces/north/settings/program?error=circle')
    expect(io.circles).toHaveBeenCalledWith(NORTH)
    nothingWritten()
  })

  it('does not link a Plan the caller’s Space does not run, and still creates the Program', async () => {
    signIn('north-admin')
    io.plan.mockResolvedValue(null)
    await expect(createSpaceProgramAction('north', '30000000-0000-4000-8000-000000000001', form({ name: 'Sample Method', oneLiner: 'An invented line', sourceCircleId: 'circle-1' })))
      .rejects.toThrow('redirect:/channels/sample-method')
    expect(io.plan).toHaveBeenCalledWith(NORTH, '30000000-0000-4000-8000-000000000001')
    expect(io.create).toHaveBeenCalledWith(expect.objectContaining({ spacePlanId: null }))
    expect(io.transition).not.toHaveBeenCalled()
  })

  it('requires every field before any write', async () => {
    signIn('north-admin')
    await expect(createSpaceProgramAction('north', null, form({ name: ' ', oneLiner: 'x', sourceCircleId: 'circle-1' }))).rejects.toThrow('error=missing')
    await expect(updateSpaceProgramAction('north', CHANNEL_NORTH, form({ name: 'x', oneLiner: '' }))).rejects.toThrow('error=missing')
    await expect(refreshProgramBlueprintAction('north', CHANNEL_NORTH, form({}))).rejects.toThrow('error=missing')
    nothingWritten()
  })
})
