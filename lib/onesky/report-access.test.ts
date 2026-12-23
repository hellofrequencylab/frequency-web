import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkReportAccess, prepareReport } from '@/app/(main)/spaces/[slug]/onesky/actions'
import type { ClientBirth } from './client-report'
import { reportSpace } from './report-access'

// MOCKED: the session, the Space lookup and the membership row. The capability rule itself is the real
// spaceCapabilitiesFor, so the roles below are judged by production logic. Every name is invented.
type Role = 'admin' | 'editor' | 'moderator' | 'viewer' | null
const world = vi.hoisted(() => ({
  open: true,
  active: true,
  caller: 'host' as string | null,
  spaces: {
    'sample-studio': { id: 's1', slug: 'sample-studio', name: 'Sample Studio', type: 'space', ownerProfileId: 'owner' },
    'second-studio': { id: 's2', slug: 'second-studio', name: 'Second Studio', type: 'space', ownerProfileId: 'other-owner' },
  } as Record<string, { id: string; slug: string; name: string; type: string; ownerProfileId: string }>,
  // Active seats only. A suspended or removed seat is absent, when checking the current seat.
  seats: {} as Record<string, Record<string, string | null>>,
  database: 0,
}))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => world.open }))
// Keep both identity reads on the same simulated request, even when two users interleave.
const identity = new AsyncLocalStorage<string>()
function currentActor() { return identity.getStore() ?? world.caller }
vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => {
    const id = currentActor()
    return id ? { id } : null
  },
  getMyProfileId: async () => currentActor(),
}))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => world.spaces[slug] ?? null,
  getSpaceById: async (id: string) => {
    const space = Object.values(world.spaces).find(s => s.id === id)
    return space ? { ...space, status: world.active ? 'active' : 'suspended' } : null
  },
}))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: (type: string) => type === 'space' }))
vi.mock('@/lib/spaces/membership', async () => ({
  ...await vi.importActual<typeof import('@/lib/spaces/membership-core')>('@/lib/spaces/membership-core'),
  readSpaceMembershipFresh: async (space: string, profile: string) => {
    const role = world.seats[space]?.[profile]
    return role ? { status: 'active', role } : null
  },
}))
// A client report must never open a database client. Any attempt is counted and fails the test.
vi.mock('@/lib/supabase/server', () => ({ createClient: () => { world.database++; throw new Error('client reports must not touch the database') } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { world.database++; throw new Error('client reports must not touch the database') } }))

const birth: ClientBirth = { permission: true, date: '1972-11-03', precision: 'exact', time: '23:10', place: { label: 'Lisbon', lat: 38.7223, lng: -9.1393 } }
const seat = (space: string, profile: string, role: Role) => { (world.seats[space] ??= {})[profile] = role }
const spies = ['log', 'info', 'warn', 'error', 'debug'] as const

beforeEach(() => {
  Object.assign(world, { open: true, active: true, caller: 'host', seats: {}, database: 0 })
  seat('s1', 'host', 'admin')
  for (const level of spies) vi.spyOn(console, level).mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

describe('who may prepare a client report', () => {
  it('denies a report immediately when the Space is suspended', async () => {
    expect(await reportSpace('sample-studio')).not.toBeNull()
    world.active = false
    expect(await reportSpace('sample-studio')).toBeNull()
  })
  it('allows the owner and an admin, and denies every lesser or missing role', async () => {
    const cases: [string | null, Role, boolean][] = [
      ['owner', null, true], ['host', 'admin', true],
      ['editor', 'editor', false], ['moderator', 'moderator', false], ['viewer', 'viewer', false],
      ['stranger', null, false], [null, null, false],
    ]
    for (const [who, role, allowed] of cases) {
      world.caller = who
      if (who && role) seat('s1', who, role)
      expect(!!(await reportSpace('sample-studio')), String(who)).toBe(allowed)
      expect(await checkReportAccess('sample-studio'), String(who)).toBe(allowed)
      expect('reading' in await prepareReport('sample-studio', birth), String(who)).toBe(allowed)
    }
  })

  it('keeps a role inside its own Space, including by direct link', async () => {
    expect(await reportSpace('sample-studio')).toEqual({ slug: 'sample-studio', name: 'Sample Studio' })
    expect(await reportSpace('second-studio')).toBeNull()
    expect(await checkReportAccess('second-studio')).toBe(false)
    expect(await prepareReport('second-studio', birth)).toEqual({ error: 'This Space cannot prepare reports.' })
    seat('s2', 'host', 'admin')
    expect('reading' in await prepareReport('second-studio', birth)).toBe(true)
    for (const slug of ['missing-space', '../sample-studio', 'sample-studio/../second-studio', '', 'SAMPLE STUDIO']) {
      expect(await prepareReport(slug, birth)).toHaveProperty('error')
    }
  })

  it('blocks the very next report after a role is revoked, downgraded or suspended, and after the feature closes', async () => {
    const changes: (() => void)[] = [
      () => seat('s1', 'host', null),
      () => seat('s1', 'host', 'editor'),
      () => { world.caller = null },
      () => { world.open = false },
    ]
    for (const revoke of changes) {
      Object.assign(world, { open: true, active: true, caller: 'host' })
      seat('s1', 'host', 'admin')
      expect('reading' in await prepareReport('sample-studio', birth)).toBe(true)
      revoke()
      expect(await checkReportAccess('sample-studio')).toBe(false)
      expect(await prepareReport('sample-studio', birth)).toEqual({ error: 'This Space cannot prepare reports.' })
    }
    // Granting the role again restores it. Nothing was cached.
    Object.assign(world, { open: true, active: true, caller: 'host' })
    seat('s1', 'host', 'admin')
    expect('reading' in await prepareReport('sample-studio', birth)).toBe(true)
  })

  it('a role string or scope sent from the browser changes nothing', async () => {
    world.caller = 'viewer'
    seat('s1', 'viewer', 'viewer')
    const forged = { ...birth, role: 'admin', canManageMembers: true, isOwner: true, slug: 'sample-studio' } as ClientBirth
    expect(await prepareReport('sample-studio', forged)).toEqual({ error: 'This Space cannot prepare reports.' })
  })
})

describe('a client report is a calculation, not a record', () => {
  it('gives the same answer twice and from two people at once, with nothing shared between them', async () => {
    seat('s2', 'second-host', 'admin')
    const other: ClientBirth = { permission: true, date: '1995-08-01', precision: 'unknown', time: '', place: null }
    const first = await prepareReport('sample-studio', birth)
    const again = await prepareReport('sample-studio', birth)
    expect(again).toEqual(first)
    const [mine, theirs] = await Promise.all([
      identity.run('host', () => prepareReport('sample-studio', birth)),
      identity.run('second-host', () => prepareReport('second-studio', other)),
    ])
    expect(mine).toEqual(first)
    if ('error' in theirs || 'error' in first) throw new Error('expected two readings')
    expect(theirs.reading.hd).toBeNull()
    expect(theirs.reading.numbers.lifePath).toBe(33)
    expect(first.reading.numbers.lifePath).toBe(6)
  })

  it('opens no database client and writes nothing to the server log, on success or failure', async () => {
    const secretCity = 'Zzyzx Fixture Town'
    const attempts: ClientBirth[] = [
      birth,
      { ...birth, precision: 'about' },
      { ...birth, precision: 'unknown', time: '', place: null },
      { ...birth, permission: false },
      { ...birth, date: '1972-02-30' },
      { ...birth, time: '99:99' },
      { ...birth, place: { label: secretCity, lat: 91, lng: 0 } },
      { ...birth, place: { label: secretCity, lat: 80, lng: 20 } },
      { ...birth, date: '2022-03-13', time: '02:30', place: { label: secretCity, lat: 40.7128, lng: -74.006 } },
    ]
    for (const input of attempts) {
      const result = await prepareReport('sample-studio', input)
      const text = JSON.stringify(result)
      // Neither a reading nor an error message repeats what was typed.
      for (const raw of [input.date, secretCity, 'Lisbon', '23:10', '99:99', '38.7223', '-9.1393']) expect(text).not.toContain(raw)
      expect(Object.keys(result)).toEqual(['error' in result ? 'error' : 'reading'])
    }
    world.caller = 'stranger'
    await prepareReport('sample-studio', birth)
    expect(world.database).toBe(0)
    for (const level of spies) expect(console[level]).not.toHaveBeenCalled()
  })

  it('returns no birth instant, coordinates or time zone inside the reading', async () => {
    const result = await prepareReport('sample-studio', birth)
    if ('error' in result) throw new Error(result.error)
    const keys = new Set<string>()
    const walk = (value: unknown) => {
      if (!value || typeof value !== 'object') return
      for (const [key, inner] of Object.entries(value)) { keys.add(key); walk(inner) }
    }
    walk(result.reading)
    for (const banned of ['instantMs', 'date', 'time', 'place', 'lat', 'lng', 'tz', 'zone', 'birth_data', 'birthData', 'permission']) {
      expect(keys.has(banned), banned).toBe(false)
    }
    for (const raw of ['1972-11-03', '23:10', 'Lisbon', 'Europe/']) expect(JSON.stringify(result)).not.toContain(raw)
  })
})

// THE HELD FEATURE: client history. It stays off until consent and retention are specified.
describe('client history stays off', () => {
  const root = process.cwd()
  const path = (...parts: string[]) => join(root, ...parts)
  const sources = [
    path('app', '(main)', 'spaces', '[slug]', 'onesky', 'actions.ts'),
    path('app', '(main)', 'spaces', '[slug]', 'onesky', 'page.tsx'),
    path('app', '(main)', 'spaces', '[slug]', 'onesky', 'birth-city.tsx'),
    path('components', 'onesky', 'client-reports.tsx'),
    path('components', 'onesky', 'report-editor.tsx'),
    path('lib', 'onesky', 'client-report.ts'),
    path('lib', 'onesky', 'report-access.ts'),
    path('lib', 'onesky', 'reading.ts'),
    path('lib', 'onesky', 'details.ts'),
  ]

  it('the client report path has no way to save, log, track or address a client', () => {
    const banned = [
      /supabase/i, /createAdminClient|createClient/, /\.insert\(|\.upsert\(|\.update\(|\.rpc\(/,
      /localStorage|sessionStorage|indexedDB|document\.cookie|next\/headers|cookies\(/,
      /console\./, /sentry|posthog|analytics|track\(|capture\(/i, /sendBeacon|fetch\(/,
      /useRouter|useSearchParams|searchParams|pushState|replaceState|redirect\(|location\.(href|search|hash)/,
      /revalidatePath|revalidateTag|unstable_cache|['"]use cache['"]/,
    ]
    for (const file of sources) {
      const code = readFileSync(file, 'utf8')
      for (const rule of banned) expect(rule.test(code), file.replace(root, '') + ' ' + rule).toBe(false)
    }
  })

  it('the page is never cached or indexed, and the form asks the browser not to remember entries', () => {
    const page = readFileSync(sources[1], 'utf8')
    expect(page).toContain("export const dynamic = 'force-dynamic'")
    expect(page).toContain('robots: { index: false, follow: false }')
    expect(readFileSync(sources[3], 'utf8')).toContain('autoComplete="off"')
    const editor = readFileSync(sources[4], 'utf8')
    expect(editor.match(/autoComplete="off"/g)).toHaveLength(2)
    // The downloaded file carries a fixed name, never the person's label.
    expect(editor).toContain("a.download = 'OneSky-report.txt'")
  })

  it('no migration creates a place to keep client reports', () => {
    const dir = path('supabase', 'migrations')
    const kept = /(client[_ ]?(report|chart|reading|birth|history)|onesky[_ ]?(client|report|session|history))/i
    for (const name of readdirSync(dir)) {
      expect(kept.test(name), name).toBe(false)
      // Only files that mention OneSky or a birth record are read in full.
      if (!/onesky|birth|chart/i.test(name)) continue
      expect(kept.test(readFileSync(join(dir, name), 'utf8')), name).toBe(false)
    }
  })
})
