import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Chapters screen of a Space's Program, now a read-only list (ADR-2041, LIVE-4857): Chapter
// is an automatic badge, so every published Circle carrying the Program's Channel is a Chapter,
// listed by itself, biggest first. Nobody hides, reorders, approves or closes one; pausing the
// whole Program is the one switch left. Proven here as the list members see, the list the
// manager sees, and the screen's states (empty, locked, denied, failed, read by staff).
//
// MOCKED: the database is an in-memory fake, and the signed-in member is set per test. REAL: the
// seat rules (lib/spaces/entitlements.ts, membership.ts, function-access.ts read the fake
// space_members table), the Chapters page, the retired Enrollment route, the Program page and the
// Programs data layer in lib/channels/programs.ts, including what a MEMBER then sees
// (listChapters) and may do (startChapter). The blueprint copy (lib/circles/remix.ts) is replaced
// by one that makes a draft Circle. The paid `program` entitlement is Path A's and is faked where
// the app reads it, on the Space row.

type Row = Record<string, unknown>
const store: Record<string, Row[]> = {}
const tbl = (t: string): Row[] => (store[t] ??= [])

const io = vi.hoisted(() => ({
  caller: null as null | { id: string; webRole: string },
  platformStaff: false,
  failCircles: false,
  failPrograms: false,
  touched: new Set<string>(),
  seq: 0,
}))

const KEYS: Record<string, string[]> = {
  circle_channels: ['circle_id', 'topical_channel_id'],
}
// The retired listing and enrollment tables. Nothing may read them any more: a read throws.
const RETIRED = new Set(['program_chapter_listings', 'program_enrollment'])

function from(table: string) {
  io.touched.add(table)
  if (RETIRED.has(table)) throw new Error(`retired table read: ${table}`)
  const filters: Array<(r: Row) => boolean> = []
  const failure = (table === 'circles' && io.failCircles) || (table === 'topical_channels' && io.failPrograms) ? { code: 'XX000', message: 'injected read failure' } : null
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
        written = (Array.isArray(payload) ? payload : [payload]).map((p) => ({ ...p }))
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
          else tbl(table).push({ ...p })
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

import ProgramChaptersPage from './chapters/page'
import ProgramEnrollmentPage from './enrollment/page'
import ProgramPage from './page'
import { createSpaceProgram, listChapters, readChapters, readSpacePrograms, startChapter } from '@/lib/channels/programs'
import { NOT_TAKING_CHAPTERS, refusalLine } from '@/lib/programs/refusal'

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
const BASE = '/spaces/north/settings/program'
const memberSees = async () => (await listChapters(P_NORTH)).map((c) => c.name)
const snapshot = () => JSON.stringify(store)
const chaptersPage = async () => renderToStaticMarkup(await ProgramChaptersPage({ params: Promise.resolve({ slug: 'north' }) }))
const programPage = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await ProgramPage({ params: Promise.resolve({ slug: 'north' }), searchParams: Promise.resolve(query) }))
/** The names on the manager's list, in the order shown. */
const listed = (html: string) => [...html.matchAll(/<a href="\/circles\/[^"]+">([^<]+)<\/a>/g)].map((m) => m[1])
const attach = (id: string) => {
  tbl('circles').find((r) => r.id === id)!.topical_channel_id = P_NORTH
  tbl('circle_channels').push({ circle_id: id, topical_channel_id: P_NORTH, position: 1 })
}

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  Object.assign(io, { caller: null, platformStaff: false, failCircles: false, failPrograms: false, touched: new Set<string>(), seq: 0 })
  store.spaces = [
    { id: NORTH, slug: 'north', name: 'Sample Studio North', owner_profile_id: 'north-owner' },
    { id: SOUTH, slug: 'south', name: 'Sample Studio South', owner_profile_id: 'south-owner' },
  ]
  store.topical_channels = [
    { id: P_NORTH, name: 'North Method', slug: 'north-method', description: null, cover_image: null, category: 'movement', owner_space_id: NORTH, template_id: 'blueprint-n', is_active: true, space_plan_id: null, display_order: 1 },
    { id: P_SOUTH, name: 'South Method', slug: 'south-method', description: null, cover_image: null, category: 'movement', owner_space_id: SOUTH, template_id: 'blueprint-s', is_active: true, space_plan_id: null, display_order: 1 },
  ]
  store.profiles = [{ id: 'host-a', display_name: 'Local Member' }, { id: 'north-admin', display_name: 'Sample Admin' }]
  circle(ONE, 'Chapter One', { topical_channel_id: P_NORTH, member_count: 9, space_id: NORTH, city: 'Sample City' })
  circle(TWO, 'Chapter Two', { topical_channel_id: P_NORTH, member_count: 5, status: 'forming' })
  circle(THREE, 'Chapter Three', { topical_channel_id: P_NORTH, member_count: 2 })
  circle(SPARE, 'Spare Circle', { space_id: NORTH })
  circle(SOUTH_CIRCLE, 'South Chapter', { topical_channel_id: P_SOUTH, space_id: SOUTH })
  circle(OUTSIDE, 'Outside Circle')
  store.circle_channels = [ONE, TWO, THREE].map((id) => ({ circle_id: id, topical_channel_id: P_NORTH, position: 1 }))
  tbl('circle_channels').push({ circle_id: SOUTH_CIRCLE, topical_channel_id: P_SOUTH, position: 1 })
  seat('north-admin', NORTH, 'admin')
  seat('north-editor', NORTH, 'editor')
  seat('south-admin', SOUTH, 'admin')
})

describe('every published Circle running the Program is a Chapter (ADR-2041)', () => {
  beforeEach(() => signIn('north-admin'))

  it('the manager reads the same list members see, biggest first, with city, status and members', async () => {
    expect(await memberSees()).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
    const html = await chaptersPage()
    expect(listed(html)).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
    expect(html).toContain('href="/circles/chapter-one"')
    expect(html).toContain('Sample City · 9 of 12 members')
    expect(html).toContain('Forming')
    expect(html).toContain('Active')
    expect(html).toContain('Every published Circle running your Program is a Chapter. Members start one from your Program&#x27;s page.')
  })

  it('is read only: no form, no button, no field, nothing to hide, reorder or approve', async () => {
    const html = await chaptersPage()
    expect(html).not.toContain('<form')
    expect(html).not.toMatch(/<(button|input|select|textarea)\b/)
    for (const gone of ['Move up', 'Hide', 'Remove', 'A line about', 'Waiting', 'Enrollment']) expect(html).not.toContain(gone)
  })

  it('a Circle a Host points at the Channel is a Chapter at once, with nobody approving it', async () => {
    attach(OUTSIDE)
    expect(await memberSees()).toContain('Outside Circle')
    expect(listed(await chaptersPage())).toContain('Outside Circle')
  })

  it('a started Chapter is a private draft, off both lists until its Circle is published', async () => {
    const draft = await startChapter({ channelId: P_NORTH, profileId: 'local-member' })
    expect(tbl('circles').find((r) => r.id === draft.circleId)).toMatchObject({ status: 'draft', host_id: 'local-member' })
    expect(await memberSees()).not.toContain('Draft Chapter 1')
    expect(listed(await chaptersPage())).not.toContain('Draft Chapter 1')
    tbl('circles').find((r) => r.id === draft.circleId)!.status = 'forming'
    expect(await memberSees()).toContain('Draft Chapter 1')
    expect(listed(await chaptersPage())).toContain('Draft Chapter 1')
  })

  it('nothing reads the retired listing or enrollment tables', async () => {
    await memberSees()
    await chaptersPage()
    await startChapter({ channelId: P_NORTH, profileId: 'local-member' })
    expect([...io.touched].filter((t) => t.startsWith('program_'))).toEqual([])
  })

  it('pause is the one switch left: a paused Program refuses a new Chapter as data, and the screen says so', async () => {
    tbl('topical_channels')[0].is_active = false
    const refused = await startChapter({ channelId: P_NORTH, profileId: 'local-member' }).catch((e: unknown) => e)
    expect(refusalLine(refused)).toBe(NOT_TAKING_CHAPTERS)
    expect(tbl('circles').filter((r) => r.status === 'draft')).toHaveLength(0)
    const html = await chaptersPage()
    expect(html).toContain('Your Program is paused, so no new Chapters can start.')
    expect(html).toContain('Chapter One') // the Chapters already running stay listed
  })
})

describe('the retired Enrollment screen', () => {
  it('sends an old link to the Chapters list', async () => {
    await expect(ProgramEnrollmentPage({ params: Promise.resolve({ slug: 'north' }) })).rejects.toThrow(`redirect:${BASE}/chapters`)
  })
})

describe('the screen, state by state', () => {
  it('denied: someone who does not manage the Space gets "not found", like a Space that does not exist', async () => {
    for (const who of ['south-admin', 'local-member', null]) {
      signIn(who)
      await expect(chaptersPage()).rejects.toBeInstanceOf(NotFound)
    }
  })

  it('locked: an editor sees why, with no Chapter named', async () => {
    signIn('north-editor')
    const html = await chaptersPage()
    expect(html).toContain('Program is turned off for this space, or your role does not include it')
    expect(html).not.toContain('Chapter One')
    expect(html).toContain(`href="${BASE}"`) // the way back
  })

  it('empty: no Program yet points to Program settings; a Program with no Chapters says so', async () => {
    signIn('north-admin')
    const saved = store.topical_channels
    store.topical_channels = saved.filter((r) => r.id !== P_NORTH)
    expect(await chaptersPage()).toContain('No Program yet')
    store.topical_channels = saved
    store.circles = tbl('circles').filter((r) => r.topical_channel_id !== P_NORTH)
    store.circle_channels = []
    expect(await chaptersPage()).toContain('No Chapters yet')
  })

  it('recovery: Chapters that could not be read say nothing was changed and offer another try', async () => {
    signIn('north-admin')
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    io.failCircles = true
    const html = await chaptersPage()
    expect(html).toContain('Could not load your Chapters')
    expect(html).toContain(`href="${BASE}/chapters"`)
    expect(html).not.toContain('No Chapters yet')
    io.failCircles = false
    quiet.mockRestore()
    expect(await chaptersPage()).toContain('Chapter One')
  })

  it('recovery: a Program that could not be read is not "No Program yet" on either screen, and each offers another try', async () => {
    signIn('north-admin')
    io.failPrograms = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const screens = [
      [await programPage(), BASE],
      [await programPage({ plan: 'plan-1' }), `${BASE}?plan=plan-1`],
      [await chaptersPage(), `${BASE}/chapters`],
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

  it('staff previewing a Space they do not manage read the same list', async () => {
    io.caller = { id: 'janitor', webRole: 'janitor' }
    const html = await chaptersPage()
    expect(listed(html)).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
    expect(html).not.toContain('<form')
  })

  it('the Program page links to the Chapters list and no longer to Enrollment', async () => {
    signIn('north-admin')
    const html = await programPage()
    expect(html).toContain(`href="${BASE}/chapters"`)
    expect(html).not.toContain(`${BASE}/enrollment`)
  })

  it('keyboard and screen reader: every stop is a named link, the screen links back, and no em dash', async () => {
    signIn('north-admin')
    const html = await chaptersPage()
    expect(html).toContain(`<a href="${BASE}">Program</a>`)
    expect(html).toContain('aria-labelledby="chapter-list"')
    for (const a of html.matchAll(/<a [^>]*>([^<]*)<\/a>/g)) expect(a[1].trim().length).toBeGreaterThan(0)
    expect(html).not.toContain('—')
  })
})
