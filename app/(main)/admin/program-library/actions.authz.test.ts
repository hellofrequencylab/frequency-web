import { beforeEach, describe, expect, it, vi } from 'vitest'

// Who may write a Program's kit and start its to-do list. The Program Library lists every Program,
// the ones Frequency runs and the ones a Space runs, and its floor is a community Host. A member
// becomes a Host by starting any Circle, so the floor alone let a Host with no seat in a Space write
// that Space's Program kit and put a Plan and its tasks on that Space's board.
//
// MOCKED: the database is an in-memory fake and the signed-in member is set per test. The role
// rules are the real ones: lib/admin/guard.ts, lib/spaces/entitlements.ts, lib/spaces/membership.ts
// and lib/spaces/function-access.ts read seats from the fake space_members table, so removing a row
// is what revokes someone. The writers (lib/programs/library-data.ts) are real too, so "nothing
// was written" is read from the tables.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])

const io = vi.hoisted(() => ({
  caller: null as null | { id: string; community_role: string; webRole: string },
  staffDesk: null as null | { role: string },
}))

function from(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  const match = (r: Row) => filters.every((f) => f(r))
  let mode: 'select' | 'update' | 'delete' = 'select'
  let patch: Row = {}
  let inserted: Row[] | null = null
  const run = () => {
    if (inserted) return inserted
    if (mode === 'update') { const hit = tbl(table).filter(match); for (const r of hit) Object.assign(r, patch); return hit }
    if (mode === 'delete') { const hit = tbl(table).filter(match); store[table] = tbl(table).filter((r) => !match(r)); return hit }
    return tbl(table).filter(match)
  }
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
    is: (c: string, v: unknown) => { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return q },
    insert: (payload: Row | Row[]) => {
      inserted = (Array.isArray(payload) ? payload : [payload]).map((p) => ({ id: `${table}-${tbl(table).length + 1}-${Math.random().toString(36).slice(2, 6)}`, ...p }))
      tbl(table).push(...inserted)
      return q
    },
    upsert: (payload: Row, opts: { onConflict: string }) => {
      const keys = opts.onConflict.split(',').map((k) => k.trim())
      const existing = tbl(table).find((r) => keys.every((k) => r[k] === payload[k]))
      if (existing) Object.assign(existing, payload)
      else tbl(table).push({ ...payload })
      inserted = [payload]
      return q
    },
    update: (payload: Row) => { mode = 'update'; patch = payload; return q },
    delete: () => { mode = 'delete'; return q },
    async maybeSingle() { return { data: run()[0] ?? null, error: null } },
    async single() { const rows = run(); return rows[0] ? { data: rows[0], error: null } : { data: null, error: { message: 'no rows' } } },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
  }
  return q
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => from(t) }) }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => false }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => io.caller?.id ?? null, getCallerProfile: async () => io.caller, isPlatformStaff: async () => io.caller?.webRole === 'admin' }))
vi.mock('@/lib/auth/mfa', () => ({ requireStaffAal2: async () => {} }))
vi.mock('@/lib/staff', () => ({ getStaffMember: async () => io.staffDesk }))
vi.mock('@/lib/permissions', () => ({ getCapabilityOverrides: async () => undefined }))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => {} }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => {
    const row = tbl('spaces').find((r) => r.id === id)
    return row ? { id: row.id, slug: row.slug, name: row.name, status: 'active', ownerProfileId: row.owner_profile_id, entitlements: row.entitlements ?? {} } : null
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`) } }))

import { saveKitSlotAction, startProgramPlanAction } from './actions'
import { KIT_SLOTS } from '@/lib/programs/kit'
import { isError } from '@/lib/action-result'

const NORTH = '10000000-0000-4000-8000-000000000001' // Sample Studio North
const SOUTH = '10000000-0000-4000-8000-000000000002' // Sample Studio South
const HQ = '10000000-0000-4000-8000-000000000003' // the Frequency Space
const P_NORTH = '20000000-0000-4000-8000-000000000001' // the Program Sample Studio North runs
const P_HOUSE = '20000000-0000-4000-8000-000000000002' // a Program Frequency runs
const SLOT = KIT_SLOTS.find((s) => s.kind !== 'image' && s.kind !== 'link')!.key

const host = (id: string) => ({ id, community_role: 'host', webRole: 'none' })
const kitForm = (channelId: string) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries({ channelId, programSlug: 'sample', slot: SLOT, body: 'Invented kit text', imageUrl: '', linkUrl: '', status: 'ready' })) fd.set(k, v)
  return fd
}
const planForm = (channelId: string) => {
  const fd = new FormData()
  fd.set('channelId', channelId)
  fd.set('programSlug', 'sample')
  return fd
}
const seat = (profileId: string, spaceId: string, role: string, status = 'active') =>
  tbl('space_members').push({ id: `${profileId}-${spaceId}`, space_id: spaceId, profile_id: profileId, role, status, invited_by: null, created_at: '2026-01-01' })

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  store.spaces = [
    { id: NORTH, slug: 'sample-north', name: 'Sample Studio North', owner_profile_id: 'north-owner' },
    { id: SOUTH, slug: 'sample-south', name: 'Sample Studio South', owner_profile_id: 'south-owner' },
    { id: HQ, slug: 'hq', name: 'Frequency', owner_profile_id: 'frequency' },
  ]
  store.topical_channels = [
    { id: P_NORTH, name: 'North Method', slug: 'north-method', owner_space_id: NORTH, template_id: 'blueprint-n', space_plan_id: null, is_active: true },
    { id: P_HOUSE, name: 'House Program', slug: 'house', owner_space_id: null, template_id: 'blueprint-h', space_plan_id: null, is_active: true },
  ]
  seat('north-admin', NORTH, 'admin')
  seat('north-editor', NORTH, 'editor')
  seat('south-admin', SOUTH, 'admin')
  io.caller = null
  io.staffDesk = null
})

const nothingWritten = () => {
  expect(tbl('program_kit_items')).toHaveLength(0)
  expect(tbl('space_plans')).toHaveLength(0)
  expect(tbl('crm_tasks')).toHaveLength(0)
  expect(tbl('topical_channels').every((r) => r.space_plan_id === null)).toBe(true)
}

describe('a Program a Space runs is written only by that Space’s Program managers, or by staff', () => {
  it('refuses a Host who manages a different Space', async () => {
    io.caller = host('south-admin')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(true)
    expect(isError(await startProgramPlanAction(planForm(P_NORTH)))).toBe(true)
    nothingWritten()
  })

  it('refuses a Host with no seat anywhere', async () => {
    io.caller = host('circle-host')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(true)
    expect(isError(await startProgramPlanAction(planForm(P_NORTH)))).toBe(true)
    nothingWritten()
  })

  it('lets the Space’s own admin save the kit and start the to-do list, in that Space', async () => {
    io.caller = host('north-admin')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(false)
    expect(tbl('program_kit_items')).toEqual([expect.objectContaining({ channel_id: P_NORTH, slot: SLOT, updated_by: 'north-admin' })])
    expect(isError(await startProgramPlanAction(planForm(P_NORTH)))).toBe(false)
    expect(tbl('space_plans')).toEqual([expect.objectContaining({ space_id: NORTH, owner_profile_id: 'north-admin' })])
    expect(tbl('crm_tasks').length).toBeGreaterThan(0)
    expect(tbl('crm_tasks').every((t) => t.space_id === NORTH)).toBe(true)
  })

  it('lets the Space’s owner in without a seat row', async () => {
    io.caller = host('north-owner')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(false)
  })

  it('refuses an admin whose seat was removed, and one whose seat was suspended', async () => {
    io.caller = host('north-admin')
    store.space_members = tbl('space_members').filter((r) => r.profile_id !== 'north-admin')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(true)
    expect(isError(await startProgramPlanAction(planForm(P_NORTH)))).toBe(true)
    seat('north-admin', NORTH, 'admin', 'suspended')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(true)
    nothingWritten()
  })

  it('refuses an editor of the same Space, because running a Program is an admin tool', async () => {
    io.caller = host('north-editor')
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(true)
    expect(isError(await startProgramPlanAction(planForm(P_NORTH)))).toBe(true)
    nothingWritten()
  })

  it('refuses the Space’s admin once Program is switched off for that Space', async () => {
    io.caller = host('north-admin')
    tbl('spaces')[0].entitlements = { program: false } // the entitlement result, faked where the app reads it
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(true)
    nothingWritten()
  })

  it('lets platform staff who host, and the community staff desk, write it', async () => {
    io.caller = { id: 'staff', community_role: 'host', webRole: 'admin' }
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(false)
    io.caller = { id: 'desk', community_role: 'member', webRole: 'none' }
    io.staffDesk = { role: 'support' } // a staff desk role with write access to Community
    expect(isError(await saveKitSlotAction(kitForm(P_NORTH)))).toBe(false)
    expect(isError(await startProgramPlanAction(planForm(P_NORTH)))).toBe(false)
    expect(tbl('program_kit_items')).toHaveLength(1)
  })
})

describe('a Program Frequency runs keeps the Library’s own floor', () => {
  it('lets a community Host save its kit and start its to-do list on the Frequency Space', async () => {
    io.caller = host('circle-host')
    expect(isError(await saveKitSlotAction(kitForm(P_HOUSE)))).toBe(false)
    expect(isError(await startProgramPlanAction(planForm(P_HOUSE)))).toBe(false)
    expect(tbl('space_plans')).toEqual([expect.objectContaining({ space_id: HQ })])
  })

  it('starts one to-do list when the button is pressed twice', async () => {
    io.caller = host('circle-host')
    const results = await Promise.all([startProgramPlanAction(planForm(P_HOUSE)), startProgramPlanAction(planForm(P_HOUSE))])
    expect(results.filter((r) => !isError(r))).toHaveLength(1)
    expect(tbl('space_plans')).toHaveLength(1)
  })
})

describe('nobody below the floor writes anything', () => {
  it.each([
    ['a signed-out visitor', null],
    ['a member who hosts nothing', { id: 'member', community_role: 'member', webRole: 'none' }],
    ['a Crew member', { id: 'crew', community_role: 'crew', webRole: 'none' }],
  ])('refuses %s on both kinds of Program', async (_name, caller) => {
    io.caller = caller
    for (const program of [P_NORTH, P_HOUSE]) {
      expect(isError(await saveKitSlotAction(kitForm(program)))).toBe(true)
      expect(isError(await startProgramPlanAction(planForm(program)))).toBe(true)
    }
    nothingWritten()
  })

  it('refuses a Program that does not exist', async () => {
    io.caller = host('circle-host')
    expect(isError(await saveKitSlotAction(kitForm('20000000-0000-4000-8000-00000000dead')))).toBe(true)
    nothingWritten()
  })
})
