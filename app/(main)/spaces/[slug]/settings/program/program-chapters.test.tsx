import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Decision 9: the Chapters and Enrollment screens of a Space's Program, as a full management
// journey (start, add, edit, reorder, list, hide, remove, open, close) and as states (loading
// is the route's own boundary; here: empty, locked, denied, failed, not switched on, read only).
//
// MOCKED: the database is an in-memory fake with the unique keys the real tables carry, and the
// signed-in member is set per test. REAL: the seat rules (lib/spaces/entitlements.ts,
// membership.ts, function-access.ts read the fake space_members table, so deleting a row is what
// revokes someone), the actions, both pages, lib/programs/chapters.ts, chapter-listings.ts and
// the Programs data layer in lib/channels/programs.ts, including what a MEMBER then sees
// (listChapters) and may do (startChapter). The blueprint copy (lib/circles/remix.ts) is replaced
// by one that makes a draft Circle. The real tables, their grants and two database sessions are
// in test/local-db/programs_chapters.py. The paid `program` entitlement is Path A's and is faked
// where the app reads it, on the Space row.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])

const io = vi.hoisted(() => ({
  caller: null as null | { id: string; webRole: string },
  platformStaff: false,
  tablesMissing: false,
  failCircles: false,
  failPrograms: false,
  seq: 0,
}))

const KEYS: Record<string, string[]> = {
  program_chapter_listings: ['channel_id', 'circle_id'],
  program_enrollment: ['channel_id'],
  circle_channels: ['circle_id', 'topical_channel_id'],
}
const DEFAULTS: Record<string, Row> = {
  program_chapter_listings: { position: 0, published: true, note: null },
  program_enrollment: { is_open: true, note: null },
}
const NEW_TABLES = new Set(['program_chapter_listings', 'program_enrollment'])

function from(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  const gone = NEW_TABLES.has(table) && io.tablesMissing
  const broken = (table === 'circles' && io.failCircles) || (table === 'topical_channels' && io.failPrograms)
  const failure = gone ? { code: '42P01', message: `relation "public.${table}" does not exist` } : broken ? { code: 'XX000', message: 'injected read failure' } : null
  let duplicate: { code: string; message: string } | null = null
  let mode: 'select' | 'update' | 'delete' | 'written' = 'select'
  let patch: Row = {}
  let written: Row[] = []
  let sort: string | null = null
  let asc = true
  const run = (): Row[] => {
    if (mode === 'written') return written
    const hit = tbl(table).filter((r) => filters.every((f) => f(r)))
    if (mode === 'update') for (const r of hit) Object.assign(r, patch)
    if (mode === 'delete') store[table] = tbl(table).filter((r) => !hit.includes(r))
    const out = hit.map((r) => ({ ...r }))
    if (sort) out.sort((a, b) => (Number(a[sort!] ?? 0) - Number(b[sort!] ?? 0)) * (asc ? 1 : -1))
    return out
  }
  const answer = () => (failure || duplicate ? { data: null, error: failure ?? duplicate } : { data: run(), error: null })
  const q: Record<string, unknown> = {
    select: () => q,
    limit: () => q,
    order: (c: string, o?: { ascending?: boolean }) => { sort = c; asc = o?.ascending !== false; return q },
    eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q },
    neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return q },
    gt: (c: string, v: number) => { filters.push((r) => Number(r[c]) > v); return q },
    in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q },
    is: (c: string, v: unknown) => { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return q },
    // The one `or` the Programs layer sends: topical_channel_id.eq.<id>[,id.in.(a,b)]
    or: (expr: string) => {
      const channel = /topical_channel_id\.eq\.([A-Za-z0-9-]+)/.exec(expr)?.[1]
      const ids = /id\.in\.\(([^)]*)\)/.exec(expr)?.[1]?.split(',') ?? []
      filters.push((r) => r.topical_channel_id === channel || ids.includes(String(r.id)))
      return q
    },
    insert: (payload: Row | Row[]) => {
      if (!failure) {
        written = (Array.isArray(payload) ? payload : [payload]).map((p) => ({ ...(DEFAULTS[table] ?? {}), ...p }))
        // The real tables refuse a second row with the same key, all or nothing.
        const keys = KEYS[table]
        if (keys && written.some((p) => tbl(table).some((r) => keys.every((k) => r[k] === p[k])))) {
          duplicate = { code: '23505', message: `duplicate key value violates unique constraint "${table}_pkey"` }
          written = []
        } else tbl(table).push(...written)
      }
      mode = 'written'
      return q
    },
    upsert: (payload: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) => {
      if (!failure) {
        const keys = (opts?.onConflict ?? '').split(',').map((k) => k.trim()).filter(Boolean)
        for (const p of Array.isArray(payload) ? payload : [payload]) {
          const existing = tbl(table).find((r) => keys.every((k) => r[k] === p[k]))
          if (existing) { if (!opts?.ignoreDuplicates) Object.assign(existing, p) }
          else tbl(table).push({ ...(DEFAULTS[table] ?? {}), ...p })
        }
      }
      mode = 'written'
      return q
    },
    update: (payload: Row) => { mode = 'update'; patch = payload; return q },
    delete: () => { mode = 'delete'; return q },
    async maybeSingle() { const a = answer(); return a.error ? a : { data: (a.data as Row[])[0] ?? null, error: null } },
    then: (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
  }
  return q
}

class NotFound extends Error {}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => from(t) }) }))
vi.mock('@/lib/pricing/settings', () => ({ featureGatesLive: async () => false }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => io.caller?.id ?? null, getCallerProfile: async () => io.caller, isPlatformStaff: async () => io.platformStaff }))
vi.mock('@/lib/collective/network-tools-store', () => ({ networkCentralAdminReach: async () => false }))
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => {
    const row = tbl('spaces').find((r) => r.id === id)
    return row ? { ...row, status: row.status ?? 'active', ownerProfileId: row.owner_profile_id } : null
  },
  getVisibleSpaceBySlug: async (slug: string) => {
    const row = tbl('spaces').find((r) => r.slug === slug)
    return row ? { id: row.id, slug: row.slug, name: row.name, brandName: null, type: 'business', ownerProfileId: row.owner_profile_id, entitlements: row.entitlements ?? {} } : null
  },
}))
vi.mock('@/lib/circles/store', () => ({ listCirclesForSpace: async (spaceId: string) => tbl('circles').filter((r) => r.space_id === spaceId) }))
vi.mock('@/lib/circles/remix', () => ({
  remixTemplate: async ({ profileId }: { profileId: string }) => {
    const n = ++io.seq
    const id = `c0000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`
    tbl('circles').push({ id, name: `Draft Chapter ${n}`, slug: `draft-chapter-${n}`, status: 'draft', city: null, member_count: 0, member_cap: 12, host_id: profileId, space_id: null, topical_channel_id: null })
    return { circleId: id, slug: `draft-chapter-${n}` }
  },
}))
vi.mock('@/lib/log', () => ({ log: { error: vi.fn(), warn: vi.fn() }, briefError: (e: unknown) => (e instanceof Error ? e.message : '') }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(`redirect:${to}`) },
  notFound: () => { throw new NotFound('not found') },
}))
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }))
vi.mock('@/components/templates/console-templates', () => ({
  ConsoleFocusTemplate: ({ title, description, back, children }: { title: string; description?: string; back?: { href: string; label: string }; children: ReactNode }) => (
    <main>{back ? <a href={back.href}>{back.label}</a> : null}<h1>{title}</h1><p>{description}</p>{children}</main>
  ),
}))

import {
  addChapterAction,
  moveChapterAction,
  removeChapterAction,
  saveChapterNoteAction,
  setChapterListedAction,
  setEnrollmentAction,
  startChapterAsTeamAction,
} from './chapter-actions'
import ProgramChaptersPage from './chapters/page'
import ProgramEnrollmentPage from './enrollment/page'
import ProgramPage from './page'
import { createSpaceProgram, listChapters, readChapters, readSpacePrograms, startChapter } from '@/lib/channels/programs'
import { moveInOrder, orderChapters, chapterListingState, readProgramEnrollment } from '@/lib/programs/chapter-listings'
import { closedToNewChaptersLine, refusalLine } from '@/lib/programs/refusal'

const NORTH = '10000000-0000-4000-8000-000000000001'
const SOUTH = '10000000-0000-4000-8000-000000000002'
const P_NORTH = '20000000-0000-4000-8000-000000000001'
const P_SOUTH = '20000000-0000-4000-8000-000000000002'
const C = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [ONE, TWO, THREE, SPARE, SOUTH_CIRCLE, OUTSIDE] = [C(1), C(2), C(3), C(4), C(5), C(6)]

const circle = (id: string, name: string, over: Row = {}) =>
  tbl('circles').push({ id, name, slug: name.toLowerCase().replace(/ /g, '-'), status: 'active', city: null, member_count: 0, member_cap: 12, host_id: 'host-a', space_id: null, topical_channel_id: null, ...over })
const seat = (profileId: string, spaceId: string, role: string, status = 'active') =>
  tbl('space_members').push({ id: `${profileId}:${spaceId}`, space_id: spaceId, profile_id: profileId, role, status, invited_by: null, created_at: '2026-01-01' })
const signIn = (id: string | null) => { io.caller = id ? { id, webRole: 'none' } : null }
const fd = (fields: Record<string, string> = {}) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f }
const went = async (run: () => Promise<void>) => { try { await run() } catch (e) { return (e as Error).message.replace('redirect:', '') } return 'no redirect' }
const BASE = '/spaces/north/settings/program'
const listing = (id: string) => tbl('program_chapter_listings').find((r) => r.channel_id === P_NORTH && r.circle_id === id)
const memberSees = async () => (await listChapters(P_NORTH)).map((c) => c.name)
const snapshot = () => JSON.stringify(store)
const chaptersPage = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await ProgramChaptersPage({ params: Promise.resolve({ slug: 'north' }), searchParams: Promise.resolve(query) }))
const programPage = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await ProgramPage({ params: Promise.resolve({ slug: 'north' }), searchParams: Promise.resolve(query) }))
const enrollmentPage = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await ProgramEnrollmentPage({ params: Promise.resolve({ slug: 'north' }), searchParams: Promise.resolve(query) }))

/** Every write the two screens can make, aimed at North's Program. */
const writes = (channel = P_NORTH, target = ONE) => [
  ['start a Chapter', 'chapters', () => startChapterAsTeamAction('north', channel, fd())],
  ['add a Circle', 'chapters', () => addChapterAction('north', channel, fd({ circleId: SPARE }))],
  ['edit the line', 'chapters', () => saveChapterNoteAction('north', channel, target, fd({ note: 'An invented line' }))],
  ['reorder', 'chapters', () => moveChapterAction('north', channel, target, 'down', fd())],
  ['hide', 'chapters', () => setChapterListedAction('north', channel, target, false, 'chapters', fd())],
  ['remove', 'chapters', () => removeChapterAction('north', channel, target, fd())],
  ['close enrollment', 'enrollment', () => setEnrollmentAction('north', channel, false, fd({ note: 'Back in spring' }))],
  ['open enrollment', 'enrollment', () => setEnrollmentAction('north', channel, true, fd())],
] as const

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  Object.assign(io, { caller: null, platformStaff: false, tablesMissing: false, failCircles: false, failPrograms: false, seq: 0 })
  store.spaces = [
    { id: NORTH, slug: 'north', name: 'Sample Studio North', owner_profile_id: 'north-owner' },
    { id: SOUTH, slug: 'south', name: 'Sample Studio South', owner_profile_id: 'south-owner' },
  ]
  store.topical_channels = [
    { id: P_NORTH, name: 'North Method', slug: 'north-method', description: null, cover_image: null, category: 'movement', owner_space_id: NORTH, template_id: 'blueprint-n', is_active: true, space_plan_id: null, display_order: 1 },
    { id: P_SOUTH, name: 'South Method', slug: 'south-method', description: null, cover_image: null, category: 'movement', owner_space_id: SOUTH, template_id: 'blueprint-s', is_active: true, space_plan_id: null, display_order: 1 },
  ]
  store.profiles = [{ id: 'host-a', display_name: 'Local Member' }, { id: 'north-admin', display_name: 'Sample Admin' }]
  circle(ONE, 'Chapter One', { topical_channel_id: P_NORTH, member_count: 9, space_id: NORTH })
  circle(TWO, 'Chapter Two', { topical_channel_id: P_NORTH, member_count: 5 })
  circle(THREE, 'Chapter Three', { topical_channel_id: P_NORTH, member_count: 2 })
  circle(SPARE, 'Spare Circle', { space_id: NORTH })
  circle(SOUTH_CIRCLE, 'South Chapter', { topical_channel_id: P_SOUTH, space_id: SOUTH })
  circle(OUTSIDE, 'Outside Circle')
  store.circle_channels = [ONE, TWO, THREE].map((id) => ({ circle_id: id, topical_channel_id: P_NORTH, position: 1 }))
  tbl('circle_channels').push({ circle_id: SOUTH_CIRCLE, topical_channel_id: P_SOUTH, position: 1 })
  seat('north-admin', NORTH, 'admin')
  seat('north-admin-2', NORTH, 'admin')
  seat('north-editor', NORTH, 'editor')
  seat('south-admin', SOUTH, 'admin')
})

describe('the rules in one place (pure)', () => {
  it('a Chapter with no decision is listed while enrollment is open and waits while it is closed', () => {
    expect(chapterListingState(undefined, true)).toBe('listed')
    expect(chapterListingState(undefined, false)).toBe('waiting')
    expect(chapterListingState({ published: true }, false)).toBe('listed')
    expect(chapterListingState({ published: false }, true)).toBe('hidden')
  })
  it('a saved place comes first and the rest keep their order; a move at the edge changes nothing', () => {
    const rows = [{ circleId: 'b', position: 0, published: true, note: null }, { circleId: 'a', position: 1, published: true, note: null }]
    expect(orderChapters([{ id: 'a' }, { id: 'c' }, { id: 'b' }], rows).map((c) => c.id)).toEqual(['b', 'a', 'c'])
    expect(moveInOrder(['a', 'b', 'c'], 'c', 'up')).toEqual(['a', 'c', 'b'])
    expect(moveInOrder(['a', 'b', 'c'], 'a', 'up')).toEqual(['a', 'b', 'c'])
    expect(moveInOrder(['a', 'b', 'c'], 'x', 'down')).toEqual(['a', 'b', 'c'])
  })
})

describe('the management journey, as the Space’s admin', () => {
  beforeEach(() => signIn('north-admin'))

  it('starts a Chapter: a private draft in the Program, hosted by the manager, not shown to members yet', async () => {
    expect(await went(() => startChapterAsTeamAction('north', P_NORTH, fd()))).toBe('/circles/draft-chapter-1/edit')
    const draft = tbl('circles').find((r) => r.slug === 'draft-chapter-1')!
    expect(draft).toMatchObject({ status: 'draft', host_id: 'north-admin', topical_channel_id: P_NORTH })
    expect(listing(String(draft.id))).toMatchObject({ published: true, updated_by: 'north-admin' })
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
    expect(await chaptersPage()).toContain('Still a private draft')
  })

  it('adds one of the Space’s own live Circles, once, however the button is pressed twice', async () => {
    // One press after another: the second finds it already a Chapter and changes nothing.
    expect(await went(() => addChapterAction('north', P_NORTH, fd({ circleId: SPARE })))).toBe(`${BASE}/chapters?saved=1`)
    expect(await went(() => addChapterAction('north', P_NORTH, fd({ circleId: SPARE })))).toBe(`${BASE}/chapters?saved=1`)
    expect(tbl('circle_channels').filter((r) => r.circle_id === SPARE)).toHaveLength(1)
    await went(() => removeChapterAction('north', P_NORTH, SPARE, fd()))
    // Two presses at the same moment: the table's key lets one in. The other is told to try again.
    const both = await Promise.all([went(() => addChapterAction('north', P_NORTH, fd({ circleId: SPARE }))), went(() => addChapterAction('north', P_NORTH, fd({ circleId: SPARE })))])
    expect(both).toContain(`${BASE}/chapters?saved=1`)
    for (const to of both) expect(to).toMatch(/chapters\?(saved=1|error=failed)$/)
    expect(tbl('program_chapter_listings').filter((r) => r.circle_id === SPARE)).toHaveLength(1)
    expect(tbl('circle_channels').filter((r) => r.circle_id === SPARE && r.topical_channel_id === P_NORTH)).toHaveLength(1)
    expect(await memberSees()).toContain('Spare Circle')
  })

  it('refuses to add a draft, another Space’s Circle, or a Circle of no Space', async () => {
    circle(C(7), 'Unfinished Circle', { space_id: NORTH, status: 'draft' })
    const before = snapshot()
    for (const id of [C(7), SOUTH_CIRCLE, OUTSIDE, 'not-an-id', '']) {
      expect(await went(() => addChapterAction('north', P_NORTH, fd({ circleId: id })))).toMatch(/error=(circle|missing)$/)
    }
    expect(snapshot()).toBe(before)
  })

  it('edits the line about a Chapter without changing whether it is listed, and clears it', async () => {
    expect(await went(() => saveChapterNoteAction('north', P_NORTH, TWO, fd({ note: '  Tuesdays by the lake  ' })))).toBe(`${BASE}/chapters?saved=1`)
    expect(listing(TWO)).toMatchObject({ note: 'Tuesdays by the lake', published: true })
    expect(await chaptersPage()).toContain('Tuesdays by the lake')
    await went(() => saveChapterNoteAction('north', P_NORTH, TWO, fd({ note: '' })))
    expect(listing(TWO)).toMatchObject({ note: null, published: true })
    expect(await went(() => saveChapterNoteAction('north', P_NORTH, TWO, fd({ note: 'x'.repeat(161) })))).toBe(`${BASE}/chapters?error=long`)
  })

  it('reorders, and members see the Program’s order instead of biggest first', async () => {
    expect(await went(() => moveChapterAction('north', P_NORTH, THREE, 'up', fd()))).toBe(`${BASE}/chapters?moved=1`)
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Three', 'Chapter Two'])
    await went(() => moveChapterAction('north', P_NORTH, THREE, 'up', fd()))
    expect(await memberSees()).toEqual(['Chapter Three', 'Chapter One', 'Chapter Two'])
    await went(() => moveChapterAction('north', P_NORTH, THREE, 'up', fd())) // already first
    expect(await memberSees()).toEqual(['Chapter Three', 'Chapter One', 'Chapter Two'])
    expect(tbl('program_chapter_listings').map((r) => r.position).sort()).toEqual([0, 1, 2])
  })

  it('a move that cannot move (already first, already last) writes nothing and says so instead of "Order saved"', async () => {
    await memberSees() // touch every table a read touches, so the comparison below is only about writes
    const before = snapshot()
    expect(await went(() => moveChapterAction('north', P_NORTH, ONE, 'up', fd()))).toBe(`${BASE}/chapters?edge=1`)
    expect(await went(() => moveChapterAction('north', P_NORTH, THREE, 'down', fd()))).toBe(`${BASE}/chapters?edge=1`)
    expect(tbl('program_chapter_listings')).toHaveLength(0)
    expect(JSON.parse(snapshot())).toMatchObject(JSON.parse(before))
    const html = await chaptersPage({ edge: '1' })
    expect(html).toContain('role="status"')
    expect(html).toContain('already at that end of your list. Nothing was changed.')
    // The two end buttons stay in the page as buttons a keyboard can reach, marked unavailable.
    expect(html).toMatch(/aria-disabled="true"[^>]*aria-label="Move Chapter One up"|aria-label="Move Chapter One up"[^>]*aria-disabled="true"/)
    expect(html).not.toMatch(/<button[^>]* disabled=""/)
    expect(await went(() => moveChapterAction('north', P_NORTH, ONE, 'down', fd()))).toBe(`${BASE}/chapters?moved=1`)
  })

  it('two managers reordering at the same moment leave one whole order', async () => {
    signIn('north-admin')
    await Promise.all([went(() => moveChapterAction('north', P_NORTH, THREE, 'up', fd())), went(() => moveChapterAction('north', P_NORTH, ONE, 'down', fd()))])
    const rows = tbl('program_chapter_listings').filter((r) => r.channel_id === P_NORTH)
    expect(rows.map((r) => r.circle_id).sort()).toEqual([ONE, TWO, THREE].sort())
    expect((await memberSees()).sort()).toEqual(['Chapter One', 'Chapter Three', 'Chapter Two'])
  })

  it('hides a Chapter from the Program and lists it again; the Circle itself is untouched', async () => {
    const circleBefore = JSON.stringify(tbl('circles').find((r) => r.id === TWO))
    expect(await went(() => setChapterListedAction('north', P_NORTH, TWO, false, 'chapters', fd()))).toBe(`${BASE}/chapters?saved=1`)
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Three'])
    expect(await chaptersPage()).toContain('Hidden')
    await went(() => setChapterListedAction('north', P_NORTH, TWO, true, 'chapters', fd()))
    expect(await memberSees()).toContain('Chapter Two')
    expect(JSON.stringify(tbl('circles').find((r) => r.id === TWO))).toBe(circleBefore)
  })

  it('removes a Chapter from the Program: it stays a Circle with its host and members', async () => {
    expect(await went(() => removeChapterAction('north', P_NORTH, TWO, fd()))).toBe(`${BASE}/chapters?removed=1`)
    expect(tbl('circles').find((r) => r.id === TWO)).toMatchObject({ name: 'Chapter Two', host_id: 'host-a', member_count: 5, topical_channel_id: null })
    expect(listing(TWO)).toBeUndefined()
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Three'])
    expect(await went(() => removeChapterAction('north', P_NORTH, TWO, fd()))).toBe(`${BASE}/chapters?error=failed`) // no longer a Chapter
  })

  it('closes enrollment: members cannot start a Chapter, listed Chapters stay, a late arrival waits, the team still can', async () => {
    expect(await went(() => setEnrollmentAction('north', P_NORTH, false, fd({ note: 'We open again in spring.' })))).toBe(`${BASE}/enrollment?saved=1`)
    await expect(startChapter({ channelId: P_NORTH, profileId: 'local-member' })).rejects.toThrow('We open again in spring.')
    expect(tbl('circles').filter((r) => r.status === 'draft')).toHaveLength(0)
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])

    // A Host attaches their own Circle to the Channel by hand while it is closed.
    tbl('circles').find((r) => r.id === OUTSIDE)!.topical_channel_id = P_NORTH
    tbl('circle_channels').push({ circle_id: OUTSIDE, topical_channel_id: P_NORTH, position: 1 })
    expect(await memberSees()).not.toContain('Outside Circle')
    const page = await enrollmentPage()
    expect(page).toContain('Closed')
    expect(page).toContain('Members read: We open again in spring.')
    expect(page).toContain('Outside Circle') // under "Waiting for you"
    expect(page).toContain('16 members across 3 listed Chapters')

    expect(await went(() => setChapterListedAction('north', P_NORTH, OUTSIDE, true, 'enrollment', fd()))).toBe(`${BASE}/enrollment?saved=1`)
    expect(await memberSees()).toContain('Outside Circle')
    expect(await went(() => startChapterAsTeamAction('north', P_NORTH, fd()))).toBe('/circles/draft-chapter-1/edit')

    expect(await went(() => setEnrollmentAction('north', P_NORTH, true, fd()))).toBe(`${BASE}/enrollment?saved=1`)
    await expect(startChapter({ channelId: P_NORTH, profileId: 'local-member' })).resolves.toMatchObject({ slug: 'draft-chapter-2' })
    expect(tbl('program_enrollment')).toEqual([expect.objectContaining({ channel_id: P_NORTH, is_open: true, note: null })])
  })

  it('reordering while enrollment is closed does not list a Chapter that is waiting', async () => {
    await went(() => setEnrollmentAction('north', P_NORTH, false, fd()))
    tbl('circles').find((r) => r.id === OUTSIDE)!.topical_channel_id = P_NORTH
    tbl('circle_channels').push({ circle_id: OUTSIDE, topical_channel_id: P_NORTH, position: 1 })
    await went(() => moveChapterAction('north', P_NORTH, OUTSIDE, 'up', fd()))
    expect(listing(OUTSIDE)).toMatchObject({ published: false })
    expect(await memberSees()).not.toContain('Outside Circle')
  })

  it('a paused Program starts and adds no Chapter', async () => {
    tbl('topical_channels')[0].is_active = false
    expect(await went(() => startChapterAsTeamAction('north', P_NORTH, fd()))).toBe(`${BASE}/chapters?error=failed`)
    expect(await went(() => addChapterAction('north', P_NORTH, fd({ circleId: SPARE })))).toBe(`${BASE}/chapters?error=failed`)
    expect(await chaptersPage()).toContain('Your Program is paused')
  })
})

describe('the seat is read again on every write', () => {
  it.each([
    ['an admin of a second Space', () => signIn('south-admin')],
    ['the owner of a second Space', () => signIn('south-owner')],
    ['an editor of this Space, because Program is an admin tool', () => signIn('north-editor')],
    ['a member with no seat', () => signIn('local-member')],
    ['a signed-out visitor', () => signIn(null)],
    ['an admin whose seat was removed', () => { signIn('north-admin'); store.space_members = tbl('space_members').filter((r) => r.profile_id !== 'north-admin') }],
    ['an admin whose seat was suspended', () => { signIn('north-admin'); tbl('space_members').find((r) => r.profile_id === 'north-admin')!.status = 'suspended' }],
    ['an admin whose seat was lowered to editor', () => { signIn('north-admin'); tbl('space_members').find((r) => r.profile_id === 'north-admin')!.role = 'editor' }],
    ['this Space’s admin once Program is switched off for the Space', () => { signIn('north-admin'); tbl('spaces')[0].entitlements = { program: false } }],
  ])('refuses %s on all eight writes and changes nothing', async (_who, arrange) => {
    arrange()
    const before = snapshot()
    for (const [, screen, run] of writes()) expect(await went(run)).toBe(`${BASE}/${screen}?error=denied`)
    expect(snapshot()).toBe(before)
  })

  it('a write that worked a moment ago is refused the moment the seat is gone', async () => {
    signIn('north-admin')
    expect(await went(() => setChapterListedAction('north', P_NORTH, ONE, false, 'chapters', fd()))).toBe(`${BASE}/chapters?saved=1`)
    store.space_members = tbl('space_members').filter((r) => r.profile_id !== 'north-admin')
    const before = snapshot()
    expect(await went(() => setChapterListedAction('north', P_NORTH, ONE, true, 'chapters', fd()))).toBe(`${BASE}/chapters?error=denied`)
    expect(snapshot()).toBe(before)
  })

  it('this Space’s admin cannot reach a second Space’s Program or Chapter through a posted id', async () => {
    signIn('north-admin')
    const before = snapshot()
    for (const [name, screen, run] of writes(P_SOUTH, SOUTH_CIRCLE)) {
      if (name === 'add a Circle') continue // covered below: the Circle is North's, the Program is not
      expect(await went(run)).toBe(`${BASE}/${screen}?error=failed`)
    }
    expect(await went(() => addChapterAction('north', P_SOUTH, fd({ circleId: SPARE })))).toBe(`${BASE}/chapters?error=failed`)
    // North's own Program, but a Circle that is not its Chapter.
    for (const run of [
      () => saveChapterNoteAction('north', P_NORTH, SOUTH_CIRCLE, fd({ note: 'x' })),
      () => moveChapterAction('north', P_NORTH, SOUTH_CIRCLE, 'up', fd()),
      () => setChapterListedAction('north', P_NORTH, SOUTH_CIRCLE, false, 'chapters', fd()),
      () => removeChapterAction('north', P_NORTH, SOUTH_CIRCLE, fd()),
    ]) expect(await went(run)).toBe(`${BASE}/chapters?error=failed`)
    expect(snapshot()).toBe(before)
  })

  it('the Space’s owner, with no seat row, may write', async () => {
    signIn('north-owner')
    expect(await went(() => setChapterListedAction('north', P_NORTH, ONE, false, 'chapters', fd()))).toBe(`${BASE}/chapters?saved=1`)
  })
})

describe('the screens, state by state', () => {
  it('denied: someone who does not manage the Space gets "not found" on both screens, like a Space that does not exist', async () => {
    for (const who of ['south-admin', 'local-member', null]) {
      signIn(who)
      await expect(chaptersPage()).rejects.toBeInstanceOf(NotFound)
      await expect(enrollmentPage()).rejects.toBeInstanceOf(NotFound)
    }
  })

  it('locked: an editor sees why, with no Chapter named and no control', async () => {
    signIn('north-editor')
    for (const html of [await chaptersPage(), await enrollmentPage()]) {
      expect(html).toContain('Program is turned off for this space, or your role does not include it')
      expect(html).not.toContain('Chapter One')
      expect(html).not.toContain('<form')
      expect(html).toContain(`href="${BASE}"`) // the way back
    }
  })

  it('empty: no Program yet points to Program settings; a Program with no Chapters says so and still offers Start a Chapter', async () => {
    signIn('north-admin')
    const saved = store.topical_channels
    store.topical_channels = saved.filter((r) => r.id !== P_NORTH)
    expect(await chaptersPage()).toContain('No Program yet')
    expect(await enrollmentPage()).toContain('No Program yet')
    store.topical_channels = saved
    store.circles = tbl('circles').filter((r) => r.topical_channel_id !== P_NORTH)
    store.circle_channels = []
    const html = await chaptersPage()
    expect(html).toContain('No Chapters yet')
    expect(html).toContain('Start a Chapter')
    expect(await enrollmentPage()).toContain('Nobody yet')
  })

  it('recovery: a failed read says nothing was changed and offers another try; a failed write says the same', async () => {
    signIn('north-admin')
    io.failCircles = true
    const html = await chaptersPage()
    expect(html).toContain('Could not load your Chapters')
    expect(html).toContain(`href="${BASE}/chapters"`)
    expect(html).not.toContain('<form')
    io.failCircles = false
    const after = await chaptersPage({ error: 'failed' })
    expect(after).toContain('role="alert"')
    expect(after).toContain('That did not go through, and nothing was changed')
    expect(await chaptersPage({ error: 'denied' })).toContain('Your role on this space may have changed')
    expect(await enrollmentPage({ saved: '1' })).toContain('role="status"')
  })

  it('recovery: a Program that could not be read is not "No Program yet" on any of the three screens, and each offers another try', async () => {
    signIn('north-admin')
    io.failPrograms = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const screens = [
      [await programPage(), BASE],
      [await programPage({ plan: 'plan-1' }), `${BASE}?plan=plan-1`],
      [await chaptersPage(), `${BASE}/chapters`],
      [await enrollmentPage(), `${BASE}/enrollment`],
    ] as const
    for (const [html, retry] of screens) {
      expect(html).toContain('Could not load your Program')
      expect(html).toContain('not a missing Program')
      expect(html).toContain(`href="${retry}"`)
      expect(html).toContain('Try again')
      expect(html).not.toContain('No Program yet')
      expect(html).not.toContain('Create your Program')
      expect(html).not.toContain('<form') // nothing to press while the Program is unknown
      expect(html).not.toContain('Chapter One')
    }
    expect(quiet).toHaveBeenCalled()
    quiet.mockRestore()
    // The read comes back: the same screens show the Program again.
    io.failPrograms = false
    expect(await chaptersPage()).toContain('Chapter One')
    expect(await programPage()).toContain('North Method')
  })

  it('recovery: Chapters that could not be read are not "No Chapters yet" on the Program page or to a member', async () => {
    signIn('north-admin')
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    io.failCircles = true
    expect(await readChapters(P_NORTH)).toEqual({ ok: false })
    const html = await programPage()
    expect(html).toContain('North Method')
    expect(html).toContain('Could not load your Chapters just now. Reload this page to try again.')
    expect(html).not.toContain('No Chapters yet')
    io.failCircles = false
    quiet.mockRestore()
    expect(await readChapters(P_NORTH)).toMatchObject({ ok: true, chapters: [{ name: 'Chapter One' }, { name: 'Chapter Two' }, { name: 'Chapter Three' }] })
    expect(await programPage()).toContain('3 Chapters are running your model.')
    // An empty Program is still an empty Program.
    store.circles = tbl('circles').filter((r) => r.topical_channel_id !== P_NORTH)
    store.circle_channels = []
    expect(await readChapters(P_NORTH)).toEqual({ ok: true, chapters: [] })
    expect(await programPage()).toContain('No Chapters yet')
  })

  it('recovery: a create that cannot check for an existing Program writes nothing', async () => {
    io.failPrograms = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const before = snapshot()
    await expect(createSpaceProgram({ spaceId: SOUTH, profileId: 'south-owner', name: 'Second', oneLiner: 'An invented line', sourceCircleId: SOUTH_CIRCLE })).rejects.toThrow('Could not check whether this Space already runs a Program')
    expect(snapshot()).toBe(before)
    expect(await readSpacePrograms(NORTH)).toEqual({ ok: false })
    quiet.mockRestore()
    io.failPrograms = false
    expect(await readSpacePrograms(SOUTH)).toMatchObject({ ok: true })
    expect((await readSpacePrograms('30000000-0000-4000-8000-000000000009'))).toEqual({ ok: true, programs: [] })
  })

  it('a closed Program refuses with an error the action layer can hand back as data', async () => {
    signIn('north-admin')
    await went(() => setEnrollmentAction('north', P_NORTH, false, fd({ note: 'We open again in spring.' })))
    const refused = await startChapter({ channelId: P_NORTH, profileId: 'local-member' }).catch((e: unknown) => e)
    expect(refusalLine(refused)).toBe('We open again in spring.')
    expect(closedToNewChaptersLine(await readProgramEnrollment(P_NORTH))).toBe('We open again in spring.')
  })

  it('before the migration is applied: the list is read only, members see what they always saw, and nothing pretends to save', async () => {
    signIn('north-admin')
    io.tablesMissing = true
    const html = await chaptersPage()
    expect(html).toContain('not switched on for this space yet')
    expect(html).toContain('Chapter One')
    expect(html).not.toContain('<form')
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
    await expect(startChapter({ channelId: P_NORTH, profileId: 'local-member' })).resolves.toMatchObject({ slug: 'draft-chapter-1' })
    expect(await went(() => setEnrollmentAction('north', P_NORTH, false, fd()))).toBe(`${BASE}/enrollment?error=failed`)
    expect(await went(() => setChapterListedAction('north', P_NORTH, ONE, false, 'chapters', fd()))).toBe(`${BASE}/chapters?error=failed`)
  })

  it('read only: platform staff previewing a Space they do not manage see the Chapters and no control', async () => {
    io.caller = { id: 'janitor', webRole: 'janitor' }
    const html = await chaptersPage()
    expect(html).toContain('Chapter One')
    expect(html).not.toContain('<form')
    expect(await went(() => setChapterListedAction('north', P_NORTH, ONE, false, 'chapters', fd()))).toBe(`${BASE}/chapters?error=denied`)
  })

  it('keyboard and screen reader: every control is a named button in a form, and each screen links back', async () => {
    signIn('north-admin')
    const html = await chaptersPage()
    for (const name of ['Move Chapter Two up', 'Move Chapter Two down', 'Hide Chapter Two from your Program']) expect(html).toContain(`aria-label="${name}"`)
    expect(html).toContain('A line about Chapter Two')
    expect(html.match(/<button[^>]*type="submit"/g)!.length).toBe(html.match(/<button/g)!.length) // no click-only control
    expect(html).not.toMatch(/<(div|span)[^>]*onclick/i)
    expect(html).toMatch(/aria-label="Move Chapter One up"[^>]*disabled|disabled[^>]*aria-label="Move Chapter One up"/)
    for (const page of [html, await enrollmentPage()]) {
      expect(page).toContain(`<a href="${BASE}">Program</a>`)
      expect(page).not.toContain('—')
    }
  })
})
