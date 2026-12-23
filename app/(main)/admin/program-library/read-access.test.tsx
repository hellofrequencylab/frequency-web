import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Decision 8: the Program Library shows a Program a Space runs only to staff and to that Space's
// own people. Another Space's staff, and a Host with no seat, see nothing of it: no row, no
// count, no link, and the detail page answers as it does for a slug that does not exist.
//
// MOCKED: the database is an in-memory fake and the signed-in member is set per test. The role
// rules are the real ones (lib/admin/guard.ts, lib/spaces/entitlements.ts, lib/spaces/membership.ts
// read seats from the fake space_members table, so removing a row is what revokes someone), and
// so are the reads (lib/programs/library-data.ts) and both pages. The page chrome is replaced by
// plain tags so the test reads every word the page would send.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])
const reads: string[] = []

const io = vi.hoisted(() => ({
  caller: null as null | { id: string; community_role: string; webRole: string },
  staffDesk: null as null | { role: string },
}))

function from(table: string) {
  reads.push(table)
  const filters: Array<(r: Row) => boolean> = []
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
    neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return q },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
    is: (c: string, v: unknown) => { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return q },
    not: (c: string, _op: string, v: unknown) => { filters.push((r) => (v === null ? r[c] != null : r[c] !== v)); return q },
    async maybeSingle() { return { data: tbl(table).filter((r) => filters.every((f) => f(r)))[0] ?? null, error: null } },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: tbl(table).filter((r) => filters.every((f) => f(r))), error: null }).then(resolve),
  }
  return q
}

class NotFound extends Error {}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => from(t) }) }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => io.caller, isPlatformStaff: async () => io.caller?.webRole === 'admin' }))
vi.mock('@/lib/auth/mfa', () => ({ requireStaffAal2: async () => {} }))
vi.mock('@/lib/staff', () => ({ getStaffMember: async () => io.staffDesk }))
vi.mock('@/lib/permissions', () => ({ getCapabilityOverrides: async () => undefined }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => {
    const row = tbl('spaces').find((r) => r.id === id)
    return row ? { id: row.id, slug: row.slug, name: row.name, status: 'active', ownerProfileId: row.owner_profile_id, entitlements: row.entitlements ?? {} } : null
  },
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`redirect:${to}`) },
  notFound: () => { throw new NotFound('not found') },
}))
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }))
vi.mock('@/components/templates', () => ({
  AdminTemplate: ({ title, description, actions, back, children }: { title: string; description?: string; actions?: ReactNode; back?: { href: string; label: string }; children: ReactNode }) => (
    <main>{back ? <a href={back.href}>{back.label}</a> : null}<h1>{title}</h1><p>{description}</p>{actions}{children}</main>
  ),
  AdminSection: ({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }) => <section><h2>{title}</h2>{actions}{children}</section>,
}))
vi.mock('@/components/admin/status', () => ({ StatusChip: ({ children }: { children: ReactNode }) => <span>{children}</span> }))
vi.mock('@/components/admin/program-library/kit-slot-form', () => ({ KitSlotForm: () => <form />, StartPlanButton: () => <button>Start the to-do list</button> }))

import ProgramLibraryPage from './page'
import ProgramLibraryDetailPage from './[slug]/page'

const NORTH = '10000000-0000-4000-8000-000000000001'
const SOUTH = '10000000-0000-4000-8000-000000000002'
const P_NORTH = '20000000-0000-4000-8000-000000000001'
const P_HOUSE = '20000000-0000-4000-8000-000000000002'
const NORTH_WORDS = ['North Method', 'north-method', 'Sample Studio North', 'North Chapter', 'north-chapter', 'Secret launch task', 'invented north kit text']

const host = (id: string) => ({ id, community_role: 'host', webRole: 'none' })
const seat = (profileId: string, spaceId: string, role: string, status = 'active') =>
  tbl('space_members').push({ id: `${profileId}-${spaceId}`, space_id: spaceId, profile_id: profileId, role, status, invited_by: null, created_at: '2026-01-01' })
const list = async () => renderToStaticMarkup(await ProgramLibraryPage())
const detail = async (slug: string) => renderToStaticMarkup(await ProgramLibraryDetailPage({ params: Promise.resolve({ slug }) }))

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  reads.length = 0
  store.spaces = [
    { id: NORTH, slug: 'sample-north', name: 'Sample Studio North', owner_profile_id: 'north-owner' },
    { id: SOUTH, slug: 'sample-south', name: 'Sample Studio South', owner_profile_id: 'south-owner' },
  ]
  store.topical_channels = [
    { id: P_NORTH, name: 'North Method', slug: 'north-method', description: null, owner_space_id: NORTH, template_id: 'blueprint-n', space_plan_id: 'plan-n', is_active: true },
    { id: P_HOUSE, name: 'House Program', slug: 'house', description: null, owner_space_id: null, template_id: 'blueprint-h', space_plan_id: null, is_active: true },
  ]
  store.circles = [{ id: 'c1', name: 'North Chapter', slug: 'north-chapter', status: 'active', city: null, topical_channel_id: P_NORTH }]
  store.program_kit_items = [{ channel_id: P_NORTH, slot: 'tagline', body: 'invented north kit text', image_url: null, link_url: null, status: 'ready' }]
  store.space_plans = [{ id: 'plan-n', title: 'North Method program', space_id: NORTH, archived_at: null }]
  store.crm_tasks = [{ id: 't1', plan_id: 'plan-n', title: 'Secret launch task', status: 'open', due_at: null }]
  seat('north-admin', NORTH, 'admin')
  seat('north-viewer', NORTH, 'viewer')
  seat('south-admin', SOUTH, 'admin')
  io.caller = null
  io.staffDesk = null
})

describe('a Program a Space runs is not shown to people outside that Space', () => {
  it.each([
    ['a Host who is an admin of a second Space', 'south-admin'],
    ['the owner of a second Space', 'south-owner'],
    ['a Host with no seat anywhere', 'circle-host'],
  ])('%s: the list carries no trace of it and never reads its counts', async (_name, id) => {
    io.caller = host(id)
    const html = await list()
    expect(html).toContain('House Program')
    for (const word of NORTH_WORDS) expect(html).not.toContain(word)
    // Only the Frequency Program's Chapters and kit were asked for.
    expect(html.match(/<tr/g)).toHaveLength(2) // the header and one Program
    expect(reads).not.toContain('crm_tasks')
  })

  it('the detail page answers "not found" for it, exactly as for a slug that does not exist, before any of it is read', async () => {
    io.caller = host('south-admin')
    await expect(detail('north-method')).rejects.toBeInstanceOf(NotFound)
    const afterDenied = [...reads]
    reads.length = 0
    await expect(detail('no-such-program')).rejects.toBeInstanceOf(NotFound)
    for (const table of ['program_kit_items', 'circles', 'space_plans', 'crm_tasks', 'circle_templates']) expect(afterDenied).not.toContain(table)
  })

  it('a removed seat and a suspended seat stop reading on the next request', async () => {
    io.caller = host('north-admin')
    expect(await list()).toContain('North Method')
    store.space_members = tbl('space_members').filter((r) => r.profile_id !== 'north-admin')
    expect(await list()).not.toContain('North Method')
    await expect(detail('north-method')).rejects.toBeInstanceOf(NotFound)
    seat('north-admin', NORTH, 'admin', 'suspended')
    expect(await list()).not.toContain('North Method')
    seat('north-invited', NORTH, 'editor', 'invited')
    io.caller = host('north-invited')
    await expect(detail('north-method')).rejects.toBeInstanceOf(NotFound)
  })
})

describe('the Space’s own people and staff still read it', () => {
  it.each([
    ['the Space’s admin', host('north-admin')],
    ['the Space’s owner, with no seat row', host('north-owner')],
    ['a viewer seat on the Space', host('north-viewer')],
    ['platform staff who host', { id: 'staff', community_role: 'host', webRole: 'admin' }],
  ])('%s sees it in the list and opens it', async (_name, caller) => {
    io.caller = caller
    const html = await list()
    expect(html).toContain('North Method')
    expect(html).toContain('Sample Studio North')
    const page = await detail('north-method')
    expect(page).toContain('Secret launch task')
    expect(page).toContain('North Chapter')
    expect(page).toContain('href="/admin/program-library"') // the way back to the Library
  })

  it('the community staff desk reads every Program', async () => {
    io.caller = { id: 'desk', community_role: 'member', webRole: 'none' }
    io.staffDesk = { role: 'support' }
    expect(await list()).toContain('North Method')
  })
})

describe('a Program Frequency runs keeps the Library floor', () => {
  it('any community Host reads it', async () => {
    io.caller = host('circle-host')
    expect(await detail('house')).toContain('House Program')
  })

  it('a member below the floor is sent away before anything is read', async () => {
    io.caller = { id: 'member', community_role: 'member', webRole: 'none' }
    await expect(list()).rejects.toThrow('redirect:/feed')
    await expect(detail('house')).rejects.toThrow('redirect:/feed')
    expect(reads).toHaveLength(0)
  })

  it('an empty Library says so', async () => {
    io.caller = host('circle-host')
    store.topical_channels = []
    expect(await list()).toContain('No Programs yet')
  })
})
