import { describe, it, expect, beforeEach, vi } from 'vitest'
import { PLACEHOLDER_METER_LIMITS } from '@/lib/pricing/feature-meters'
import { allocationGrantsForPlan } from '@/lib/pricing/allocation-plan'
import { summarizeScans } from './analytics'

// SPACE-SCOPED CODES (ENTITY-SPACES-BUILD §C, Phase 2). All network-free (the supabase admin client +
// auth + store + capability seam are mocked). Locked here:
//   1. codeCapForPlan is pure + fail-small (unknown/unset plan -> the free cap).
//   2. PERMISSION GATING: createSpaceCode / setCodeSplash require canEditProfile (anonymous +
//      non-editor are rejected, nothing is written). listSpaceCodes / listSpaceScanRows return [] for
//      a non-editor (and the real rows for a janitor staff preview).
//   3. PER-PLAN CAP: a create past the Space's cap is rejected.
//   4. CROSS-SPACE ISOLATION: listSpaceCodes returns only THIS Space's codes; setCodeSplash on a code
//      whose own Space the caller cannot edit is rejected.
//   5. SPLASH: a headingless splash is rejected; null clears the stored splash.

// ── Mock the caller identity + Space resolver + capability seam (toggled per test) ──────────────
let currentProfileId: string | null = 'editor-0000-4000-a000-0000000editr'
let currentWebRole: 'none' | 'admin' | 'janitor' = 'none'
// Who pays for Crew (LIVE-3683): a free Space whose owner pays for Crew holds Crew's 1 editable code.
const crewOwners = new Set<string>()
vi.mock('@/lib/pricing/paying-accounts', () => ({
  profilePaysForCrew: vi.fn(async (id: string | null) => !!id && crewOwners.has(id)),
}))

vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => currentProfileId,
  getCallerProfile: async () =>
    currentProfileId ? { id: currentProfileId, webRole: currentWebRole } : null,
}))

// The resolved Space per id (so cross-space tests can resolve A and B). plan rides on the row for the
// untyped `spaces.plan` read inside space-codes.ts.
const spacesById: Record<string, { id: string; slug: string; ownerProfileId?: string | null }> = {
  'space-a': { id: 'space-a', slug: 'a', ownerProfileId: 'owner-a' },
  'space-b': { id: 'space-b', slug: 'b', ownerProfileId: 'owner-b' },
}
let spaceStatus = 'active'
vi.mock('@/lib/spaces/store', () => ({
  getSpaceById: async (id: string) => spacesById[id] ? { ...spacesById[id], status: spaceStatus } : null,
}))

// canEditProfile is true for the Space whose id matches `editableSpaceId` (default space-a). This
// models "the caller can edit Space A but not Space B".
let editableSpaceId: string | null = 'space-a'
vi.mock('@/lib/spaces/membership', async orig => ({
  ...await orig<typeof import('@/lib/spaces/membership')>(),
  readSpaceMembershipFresh: async (id: string, actor: string) =>
    id === editableSpaceId && actor === currentProfileId ? { status: 'active', role: 'admin' } : null,
}))
// Keep the PURE entitlement readers real (createSpaceCode / setCodeSplash now call spaceFunctionAccess
// for defense in depth, per-space-roles Phase 2); override only getSpaceCapabilities.
vi.mock('@/lib/spaces/entitlements', async (orig) => ({
  ...(await orig<typeof import('@/lib/spaces/entitlements')>()),
  getSpaceCapabilities: async (space: { id?: string } | null) => {
    const canEdit = !!space && space.id === editableSpaceId
    return {
      isOwner: canEdit,
      isAdmin: canEdit,
      role: canEdit ? 'admin' : null,
      canEditProfile: canEdit,
      canManageMembers: canEdit,
      canInvite: canEdit,
    }
  },
}))

// ── A chainable admin-client mock backed by an in-memory store ──────────────────────────────────
type CodeRow = {
  id: string
  space_id: string
  slug: string
  title: string
  destination_type: string
  target_url: string | null
  active: boolean
  scan_count: number | null
  splash: unknown
  created_at: string
  created_by?: string | null
}
type ScanRow = { qr_code_id: string; profile_id: string | null; scanned_at: string; medium: string }
type SpaceRow = { id: string; plan: string | null; limits_waived?: boolean }
type AllocationRow = {
  space_id: string
  feature_key: string
  quantity: number
  effective_from: string
  effective_to: string | null
}

const db = {
  codes: [] as CodeRow[],
  allocations: [] as AllocationRow[],
  scans: [] as ScanRow[],
  spaces: [] as SpaceRow[],
  inserts: [] as Record<string, unknown>[],
  updates: [] as { id: string; patch: Record<string, unknown> }[],
  quotaCalls: [] as { cap: number | null }[],
  rpcError: false,
  scanReadFails: false,
}

function allocationBuilder() {
  let rows = db.allocations
  const query = {
    select() { return query },
    eq(column: 'space_id' | 'feature_key', value: string) {
      rows = rows.filter(row => row[column] === value)
      return query
    },
    // Return even out-of-date rows to exercise the reader's independent validity check.
    lte() { return query },
    async or() { return { data: rows, error: null } },
  }
  return query
}

function codesBuilder() {
  const f: { space_id?: string; slug?: string; id?: string } = {}
  let pendingInsert: Record<string, unknown>[] | null = null
  let pendingUpdate: Record<string, unknown> | null = null
  const api = {
    select() {
      // a select that follows an insert returns the insert-result chain
      return api
    },
    eq(col: string, val: string) {
      if (col === 'space_id') f.space_id = val
      if (col === 'slug') f.slug = val
      if (col === 'id') f.id = val
      return api
    },
    in(col: string, vals: string[]) {
      // only used for qr_scans (the scans builder), but kept here harmlessly
      void col
      void vals
      return api
    },
    order() {
      let rows = db.codes
      if (f.space_id) rows = rows.filter((c) => c.space_id === f.space_id)
      return Promise.resolve({ data: rows, error: null })
    },
    insert(rows: Record<string, unknown>[]) {
      pendingInsert = rows
      return api
    },
    update(patch: Record<string, unknown>) {
      pendingUpdate = patch
      return api
    },
    async maybeSingle() {
      if (pendingInsert) {
        const r = pendingInsert[0]!
        const row = {
          id: `code-${db.codes.length}`,
          scan_count: 0,
          splash: null,
          created_at: '2026-06-20T00:00:00.000Z',
          ...(r as object),
        } as CodeRow
        db.codes.push(row)
        db.inserts.push(r)
        return { data: row, error: null }
      }
      // a read: by slug (slugTaken), by id (setCodeSplash space_id resolve)
      let rows = db.codes
      if (f.slug) rows = rows.filter((c) => c.slug === f.slug)
      if (f.id) rows = rows.filter((c) => c.id === f.id)
      if (f.space_id) rows = rows.filter((c) => c.space_id === f.space_id)
      if (pendingUpdate && rows[0]) {
        Object.assign(rows[0], pendingUpdate)
        db.updates.push({ id: rows[0].id, patch: pendingUpdate })
      }
      return { data: rows[0] ?? null, error: null }
    },
  }
  return api
}

function scansBuilder() {
  const f: { ids?: string[]; after?: string; ordered?: boolean } = {}
  const api = {
    select() {
      return api
    },
    in(_col: string, vals: string[]) {
      f.ids = vals
      return api
    },
    order() {
      f.ordered = true
      return api
    },
    gt(_col: string, val: string) {
      f.after = val
      return api
    },
    // Like PostgREST: never more than 1,000 rows in one answer, and an exact count beside them.
    limit(size: number) {
      if (db.scanReadFails) return Promise.resolve({ data: null, count: null, error: { message: 'down' } })
      const all = db.scans
        .map((s, i) => ({ id: String(i).padStart(6, '0'), ...s }))
        .filter((s) => (f.ids ?? []).includes(s.qr_code_id) && s.id > (f.after ?? ''))
      return Promise.resolve({ data: all.slice(0, Math.min(size, 1000)), count: all.length, error: null })
    },
  }
  return api
}

function spacesBuilder() {
  const f: { id?: string } = {}
  const api = {
    select() {
      return api
    },
    eq(col: string, val: string) {
      if (col === 'id') f.id = val
      return api
    },
    async maybeSingle() {
      const row = db.spaces.find((s) => s.id === f.id) ?? null
      return { data: row, error: null }
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'qr_codes') return codesBuilder()
      if (table === 'qr_scans') return scansBuilder()
      if (table === 'spaces') return spacesBuilder()
      if (table === 'space_plan_allocations') return allocationBuilder()
      throw new Error(`unexpected table ${table}`)
    },
    // Stands in for qr_codes_create_within_cap. The real function, and its lock, are proven on Postgres in
    // test/local-db/qr_codes_quota.py; here it only has to answer in the same shape.
    async rpc(fn: string, args: { _space: string; _owner: string; _cap: number | null; _codes: Record<string, unknown>[] }) {
      expect(fn).toBe('qr_codes_create_within_cap')
      db.quotaCalls.push({ cap: args._cap })
      if (db.rpcError) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
      if (args._codes.some((c) => db.codes.some((x) => x.slug === c.slug))) return { data: { status: 'slug_taken' }, error: null }
      const used = db.codes.filter((c) => c.space_id === args._space).length
      if (args._cap !== null && used + args._codes.length > args._cap) return { data: { status: 'over_cap', used }, error: null }
      const ids = args._codes.map((c) => {
        const row = { ...c, space_id: args._space, created_by: args._owner, owner_profile_id: args._owner }
        db.inserts.push(row)
        db.codes.push({ id: `code-${db.codes.length}`, destination_type: 'url', active: true, scan_count: 0, splash: null, created_at: 'x', ...row } as unknown as CodeRow)
        return db.codes.at(-1)!.id
      })
      return { data: { status: 'created', ids }, error: null }
    },
  }),
}))

import {
  codeCapForPlan,
  listSpaceCodes,
  listSpaceScanRows,
  createSpaceCode,
  setCodeSplash,
  spaceCodeCap,
  spaceCodeLimit,
} from './space-codes'
import { addSpaceCodeBatch } from './code-batch-actions'
import { limits, startPlan } from '@/lib/apps/plan-preview'

beforeEach(() => {
  currentProfileId = 'editor-0000-4000-a000-0000000editr'
  currentWebRole = 'none'
  editableSpaceId = 'space-a'
  spaceStatus = 'active'
  db.codes = []
  db.allocations = []
  db.scans = []
  db.spaces = [
    // space-a is on Business so the create path has room (3 editable codes); the cap tests below
    // put it on the free plan explicitly.
    { id: 'space-a', plan: 'business' },
    { id: 'space-b', plan: 'pro' },
  ]
  db.inserts = []
  db.updates = []
  db.quotaCalls = []
  db.rpcError = false
  db.scanReadFails = false
})

function seedCode(over: Partial<CodeRow> = {}) {
  db.codes.push({
    id: `code-${db.codes.length}`,
    space_id: 'space-a',
    slug: `s${db.codes.length}`,
    title: 'A code',
    destination_type: 'url',
    target_url: 'https://example.com',
    active: true,
    scan_count: 0,
    splash: null,
    created_at: '2026-06-19T00:00:00.000Z',
    ...over,
  })
}

describe('codeCapForPlan (pure, fail-small)', () => {
  it('maps known plans', () => {
    // Owner ruling 2026-10-06: free 0 editable codes, Business 3, Collective and Non Profit 5.
    expect(codeCapForPlan('free')).toBe(0)
    expect(codeCapForPlan('business')).toBe(3)
    // The retired ADR-552 labels narrow through asSpacePlan to the tier that replaced them, so they
    // read the ladder everyone else reads (ADR-917).
    expect(codeCapForPlan('pro')).toBe(3) // -> business
    expect(codeCapForPlan('practitioner')).toBe(3) // -> business
    expect(codeCapForPlan('whitelabel')).toBe(codeCapForPlan('independent')) // -> independent
    expect(codeCapForPlan('collective')).toBe(5)
    expect(codeCapForPlan('nonprofit_collective')).toBe(5)
    expect(codeCapForPlan('nonprofit')).toBe(5)
  })
  it('falls to the free cap for unset / unknown plans', () => {
    expect(codeCapForPlan(null)).toBe(0)
    expect(codeCapForPlan(undefined)).toBe(0)
    expect(codeCapForPlan('enterprise-xl')).toBe(0)
    expect(codeCapForPlan('starter')).toBe(0) // never a real plan label; unknown -> free (fail-small)
  })
})

describe('the QR cap reads the ONE quantity map (ADR-917, no second ladder)', () => {
  it('every rung of codeCapForPlan is the space_qr meter allowance, not a local number', () => {
    // `PLAN_CODE_CAPS` used to live in this module: a third plan -> number map beside the gates and the
    // meters. If this test fails, a second ladder has come back.
    const row = PLACEHOLDER_METER_LIMITS.space_qr!
    expect(codeCapForPlan('free')).toBe(row.free)
    expect(codeCapForPlan('business')).toBe(row.business)
    expect(codeCapForPlan('collective')).toBe(row.collective)
    expect(codeCapForPlan('nonprofit')).toBe(row.nonprofit)
  })
})


describe('listSpaceCodes (read gating + tenancy)', () => {
  it('returns [] for an anonymous caller', async () => {
    currentProfileId = null
    expect(await listSpaceCodes('space-a')).toEqual([])
  })

  it('returns [] for a non-editor', async () => {
    editableSpaceId = null
    seedCode()
    expect(await listSpaceCodes('space-a')).toEqual([])
  })

  it('returns the real codes for a janitor staff preview', async () => {
    editableSpaceId = null
    currentWebRole = 'janitor'
    seedCode({ title: 'Seen by staff' })
    const codes = await listSpaceCodes('space-a')
    expect(codes).toHaveLength(1)
    expect(codes[0]!.title).toBe('Seen by staff')
  })

  it('returns only THIS Space codes (cross-space isolation)', async () => {
    seedCode({ space_id: 'space-a', title: 'A1' })
    seedCode({ space_id: 'space-b', title: 'B1' })
    const codes = await listSpaceCodes('space-a')
    expect(codes.map((c) => c.title)).toEqual(['A1'])
  })

  it('reports hasSplash from a valid stored splash', async () => {
    seedCode({ splash: { heading: 'Hi', links: [] } })
    seedCode({ splash: { blurb: 'no heading' } }) // invalid -> hasSplash false
    const codes = await listSpaceCodes('space-a')
    const flags = codes.map((c) => c.hasSplash).sort()
    expect(flags).toEqual([false, true])
  })
})

describe('createSpaceCode (gating + cap + validation)', () => {
  it('rejects an anonymous caller and writes nothing', async () => {
    currentProfileId = null
    const r = await createSpaceCode('space-a', { title: 'X', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(true)
    expect(db.inserts).toHaveLength(0)
  })

  it('rejects a non-editor and writes nothing', async () => {
    editableSpaceId = null
    const r = await createSpaceCode('space-a', { title: 'X', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(db.inserts).toHaveLength(0)
  })

  it('rejects a bad target url', async () => {
    const r = await createSpaceCode('space-a', { title: 'X', targetUrl: 'notaurl' })
    expect('error' in r).toBe(true)
    expect(db.inserts).toHaveLength(0)
  })

  it('creates a code with a generated slug', async () => {
    const r = await createSpaceCode('space-a', { title: 'Poster', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(false)
    if ('data' in r) expect(r.data.slug).toMatch(/^[a-z0-9]+$/)
    expect(db.inserts).toHaveLength(1)
    expect(db.inserts[0]!.space_id).toBe('space-a')
    expect(db.inserts[0]!.target_url).toBe('https://x.com')
  })

  it('stamps the creator as the attribution owner (so a scan credits their Zaps)', async () => {
    const r = await createSpaceCode('space-a', { title: 'Poster', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(false)
    // owner_profile_id = created_by = the caller, so /q drops fq_ref for an anonymous scanner and
    // applyReferralAttribution credits the creator (mirrors the personal-code path). purpose stays null.
    expect(db.inserts[0]!.owner_profile_id).toBe('editor-0000-4000-a000-0000000editr')
    expect(db.inserts[0]!.created_by).toBe('editor-0000-4000-a000-0000000editr')
    expect(db.inserts[0]!.purpose ?? null).toBeNull()
  })

  it('honors a valid custom slug', async () => {
    const r = await createSpaceCode('space-a', {
      title: 'Poster',
      targetUrl: 'https://x.com',
      slug: 'Open House',
    })
    expect('error' in r).toBe(false)
    if ('data' in r) expect(r.data.slug).toBe('open-house')
  })

  it('rejects a custom slug already taken', async () => {
    seedCode({ slug: 'taken' })
    const r = await createSpaceCode('space-a', {
      title: 'Poster',
      targetUrl: 'https://x.com',
      slug: 'taken',
    })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/taken/i)
  })

  it('a free Space has no editable codes and is told where they come from', async () => {
    db.spaces[0]!.plan = 'free'
    crewOwners.clear()
    const r = await createSpaceCode('space-a', { title: 'First', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/Editable QR codes come with Business, and one comes with Crew/)
    expect(db.inserts).toHaveLength(0)
  })

  it('a free Space whose owner pays for Crew holds 1 editable code, and stops there (LIVE-3683)', async () => {
    db.spaces[0]!.plan = 'free'
    crewOwners.add('owner-a')
    const first = await createSpaceCode('space-a', { title: 'Door', targetUrl: 'https://x.com' })
    expect('error' in first).toBe(false)
    expect(db.inserts).toHaveLength(1)
    seedCode()
    const second = await createSpaceCode('space-a', { title: 'Second', targetUrl: 'https://x.com' })
    expect('error' in second).toBe(true)
    crewOwners.clear()
  })

  it('a Business Space stops at its 3 editable codes', async () => {
    for (let i = 0; i < 3; i++) seedCode()
    const r = await createSpaceCode('space-a', { title: 'Fourth', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/plan allows 3/i)
    expect(db.inserts).toHaveLength(0)
  })

  it('hands the plan number to the locked writer and never writes around it', async () => {
    await createSpaceCode('space-a', { title: 'Poster', targetUrl: 'https://x.com' })
    expect(db.quotaCalls).toEqual([{ cap: 3 }])
    db.rpcError = true
    const r = await createSpaceCode('space-a', { title: 'Second', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(true)
    expect(db.quotaCalls).toHaveLength(2)
    expect(db.inserts).toHaveLength(1)
  })

  it('a free Space that already has codes keeps them and adds no more (grandfathered)', async () => {
    db.spaces[0]!.plan = 'free'
    for (let i = 0; i < 5; i++) seedCode()
    const r = await createSpaceCode('space-a', { title: 'Sixth', targetUrl: 'https://x.com' })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/plan allows 5/i)
    expect(db.inserts).toHaveLength(0)
    expect(db.codes).toHaveLength(5)
  })
})

describe('setCodeSplash (gating + cross-space + splash validation)', () => {
  it('rejects an anonymous caller', async () => {
    seedCode()
    currentProfileId = null
    const r = await setCodeSplash('code-0', { heading: 'Hi', blurb: null, imageUrl: null, links: [] })
    expect('error' in r).toBe(true)
    expect(db.updates).toHaveLength(0)
  })

  it('rejects editing a code whose own Space the caller cannot edit (cross-space)', async () => {
    // The code belongs to space-b; the caller can edit only space-a.
    seedCode({ id: 'code-b', space_id: 'space-b', slug: 'b1' })
    const r = await setCodeSplash('code-b', { heading: 'Hi', blurb: null, imageUrl: null, links: [] })
    expect('error' in r).toBe(true)
    if ('error' in r) expect(r.error).toMatch(/permission/i)
    expect(db.updates).toHaveLength(0)
  })

  it('rejects a headingless splash', async () => {
    seedCode({ id: 'code-a' })
    const r = await setCodeSplash('code-a', {
      heading: '   ',
      blurb: null,
      imageUrl: null,
      links: [],
    })
    expect('error' in r).toBe(true)
    expect(db.updates).toHaveLength(0)
  })

  it('stores a valid splash for an editable code', async () => {
    seedCode({ id: 'code-a' })
    const r = await setCodeSplash('code-a', {
      heading: 'Welcome',
      blurb: 'Hi',
      imageUrl: null,
      links: [{ label: 'Book', url: 'https://x.com' }],
    })
    expect('error' in r).toBe(false)
    expect(db.updates).toHaveLength(1)
    const stored = db.updates[0]!.patch.splash as { heading: string }
    expect(stored.heading).toBe('Welcome')
  })

  it('clears the splash when passed null', async () => {
    seedCode({ id: 'code-a', splash: { heading: 'Old' } })
    const r = await setCodeSplash('code-a', null)
    expect('error' in r).toBe(false)
    expect(db.updates[0]!.patch.splash).toBeNull()
  })
})

describe('listSpaceScanRows (read gating + tenancy)', () => {
  it('returns [] for a non-editor', async () => {
    editableSpaceId = null
    seedCode({ id: 'code-a' })
    db.scans.push({ qr_code_id: 'code-a', profile_id: null, scanned_at: 'x', medium: 'qr' })
    expect(await listSpaceScanRows('space-a')).toEqual([])
  })

  it('returns [] when the Space has no codes (no empty-filter leak)', async () => {
    // space-a has no codes; scans exist for some other code id.
    db.scans.push({ qr_code_id: 'code-x', profile_id: null, scanned_at: 'x', medium: 'qr' })
    expect(await listSpaceScanRows('space-a')).toEqual([])
  })

  it('returns only this Space scans (scoped to its code ids)', async () => {
    seedCode({ id: 'code-a', space_id: 'space-a' })
    seedCode({ id: 'code-b', space_id: 'space-b' })
    db.scans.push({ qr_code_id: 'code-a', profile_id: 'p1', scanned_at: 'x', medium: 'qr' })
    db.scans.push({ qr_code_id: 'code-b', profile_id: 'p2', scanned_at: 'x', medium: 'qr' })
    const rows = await listSpaceScanRows('space-a')
    expect(rows).toHaveLength(1)
    expect(rows![0]!.qr_code_id).toBe('code-a')
  })

  it('counts every scan past the 1,000 rows one answer carries', async () => {
    seedCode({ id: 'code-a' })
    for (let i = 0; i < 2345; i++) {
      db.scans.push({ qr_code_id: 'code-a', profile_id: null, scanned_at: '2026-12-21T00:00:00Z', medium: i % 5 ? 'qr' : 'nfc' })
    }
    const summary = summarizeScans((await listSpaceScanRows('space-a'))!)
    expect(summary.total).toBe(2345)
    expect(summary.byMedium).toEqual({ qr: 1876, nfc: 469 })
  })

  it('answers null, never zero scans, when the log cannot be read', async () => {
    seedCode({ id: 'code-a' })
    db.scanReadFails = true
    expect(await listSpaceScanRows('space-a')).toBeNull()
  })
})

// ── The cap, one below, at and above (round 4) ──────────────────────────────────────────────────
//
// Base caps are distinct from settled allocations. A quote alone grants no extra codes.
describe('the code cap at its edges', () => {
  const AT_LIMIT = (n: number) => `Your plan allows ${n} codes. Remove one or upgrade to add more.`
  const add = () => createSpaceCode('space-a', { title: 'One more', targetUrl: 'https://example.test/door' })

  it.each([
    ['business', 3],
    ['collective', 5],
  ])('a %s Space one below its %i codes adds the last one, then is told the limit in plain words', async (plan, cap) => {
    db.spaces[0]!.plan = plan
    for (let i = 0; i < cap - 1; i++) seedCode()
    // Below: the last place is still free.
    expect(await add()).toEqual({ data: { slug: expect.any(String) } })
    expect(db.codes).toHaveLength(cap)
    // At: what the member reads, word for word. Nothing is written and every code is kept.
    expect(await add()).toEqual({ error: AT_LIMIT(cap) })
    expect(db.codes).toHaveLength(cap)
    expect(db.inserts).toHaveLength(1)
    expect(db.quotaCalls).toEqual([{ cap }, { cap }])
  })

  it('a Space already above its number (after a downgrade) keeps every code and is told its own count', async () => {
    db.spaces[0]!.plan = 'collective'
    for (let i = 0; i < 5; i++) seedCode()
    db.spaces[0]!.plan = 'business'
    expect(await add()).toEqual({ error: AT_LIMIT(5) })
    expect(db.codes).toHaveLength(5)
    expect(db.inserts).toHaveLength(0)
    // The writer is still handed the plan's 3, so removing one code does not open a place: 4 is above 3.
    db.codes.pop()
    expect(await add()).toEqual({ error: AT_LIMIT(4) })
    expect(db.quotaCalls).toEqual([{ cap: 3 }, { cap: 3 }])
  })

  it('the same Space after an upgrade reads the new number on its next create', async () => {
    for (let i = 0; i < 3; i++) seedCode()
    expect(await add()).toEqual({ error: AT_LIMIT(3) })
    db.spaces[0]!.plan = 'collective'
    expect(await add()).toHaveProperty('data')
    expect(db.codes).toHaveLength(4)
  })

  it('a Collective Space at 5 is refused the sixth, and one found holding 6 keeps all six and is told so', async () => {
    db.spaces[0]!.plan = 'collective'
    for (let i = 0; i < 5; i++) seedCode()
    // At 5: refused twice, the same words, nothing written.
    expect(await add()).toEqual({ error: AT_LIMIT(5) })
    expect(await add()).toEqual({ error: AT_LIMIT(5) })
    expect(db.codes).toHaveLength(5)
    // At 6 (one more than the plan holds, however it got there): still refused, every code kept, its own count read back.
    seedCode()
    expect(await add()).toEqual({ error: AT_LIMIT(6) })
    expect(db.codes).toHaveLength(6)
    expect(db.inserts).toHaveLength(0)
    expect(db.quotaCalls).toEqual([{ cap: 5 }, { cap: 5 }, { cap: 5 }])
    // The second Space is on its own count.
    expect(db.codes.every((c) => c.space_id === 'space-a')).toBe(true)
  })

  it('a Space that moves Business to Collective and back: 3, then 5, then no more, and no code is ever removed', async () => {
    // Business: the third is the last.
    for (let i = 0; i < 2; i++) seedCode()
    expect(await add()).toHaveProperty('data')
    expect(await add()).toEqual({ error: AT_LIMIT(3) })
    // Collective: the fourth and fifth are added, the sixth is not.
    db.spaces[0]!.plan = 'collective'
    expect(await add()).toHaveProperty('data')
    expect(await add()).toHaveProperty('data')
    expect(await add()).toEqual({ error: AT_LIMIT(5) })
    expect(db.codes).toHaveLength(5)
    // Back to Business: all five stay, none can be added, and removing two (5 -> 3) still leaves it full.
    db.spaces[0]!.plan = 'business'
    expect(await add()).toEqual({ error: AT_LIMIT(5) })
    expect(db.codes).toHaveLength(5)
    db.codes.splice(0, 2)
    expect(await add()).toEqual({ error: AT_LIMIT(3) })
    // One below the Business number again: the place opens.
    db.codes.pop()
    expect(await add()).toHaveProperty('data')
    expect(db.codes).toHaveLength(3)
    expect(db.quotaCalls.map((q) => q.cap)).toEqual([3, 3, 5, 5, 5, 3, 3, 3])
    expect(db.inserts).toHaveLength(4)
  })

  function studioCap(id: string) {
    const space = { ...spacesById[id]!, plan: db.spaces.find(row => row.id === id)?.plan }
    return spaceCodeCap(space)
  }

  function grant(quantity: number, overrides: Partial<AllocationRow> = {}) {
    db.allocations.push({
      space_id: 'space-a', feature_key: 'space_qr', quantity,
      effective_from: '2025-01-01T00:00:00Z', effective_to: null, ...overrides,
    })
  }

  it('honors a settled $99 Balanced mix in the studio and the writer, never a quote alone', async () => {
    const plan = startPlan()
    expect(plan.price).toBe(99)
    const planned = limits(plan).codes
    expect(planned).toBe(62)
    const purchase = allocationGrantsForPlan(plan).find(row => row.featureKey === 'space_qr')!
    expect(purchase.quantity).toBe(planned)
    expect(await studioCap('space-a')).toBe(3)
    grant(purchase.quantity)
    expect(await studioCap('space-a')).toBe(planned)
    expect(await spaceCodeLimit('space-a', 'owner-a')).toBe(planned)
    for (let i = 0; i < planned - 1; i++) seedCode()
    expect(await add()).toHaveProperty('data')
    expect(await add()).toEqual({ error: AT_LIMIT(planned) })
    expect(db.quotaCalls).toEqual([{ cap: planned }, { cap: planned }])
    expect(db.codes).toHaveLength(planned)
  })

  it('uses a settled allowance for the entire batch and leaves no partial codes when it would overflow', async () => {
    grant(51)
    for (let i = 0; i < 49; i++) seedCode()
    const text = 'Studio,https://example.org/studio\nVisit,https://example.org/visit'
    const batch = (id: string) => addSpaceCodeBatch('space-a', text, id)
    expect(await batch('1234567890abcdef')).toEqual({ data: ['code-49', 'code-50'] })
    expect(await batch('0123456789abcdef')).toEqual({ error: 'This batch exceeds your code allowance. Remove some rows and try again.' })
    expect(db.quotaCalls).toEqual([{ cap: 51 }, { cap: 51 }])
    expect(db.codes).toHaveLength(51)
  })

  it('keeps a saved 51-code purchase without stacking smaller grants or repricing to the current mix', async () => {
    grant(51)
    grant(25)
    for (let i = 0; i < 50; i++) seedCode()
    expect(await studioCap('space-a')).toBe(51)
    expect(await spaceCodeLimit('space-a', 'owner-a')).toBe(51)
    expect(await add()).toHaveProperty('data')
    expect(await add()).toEqual({ error: AT_LIMIT(51) })
    db.allocations.forEach(row => { row.effective_to = '2025-12-31T23:59:59Z' })
    expect(await studioCap('space-a')).toBe(3)
    expect(await add()).toEqual({ error: AT_LIMIT(51) })
    expect(db.codes).toHaveLength(51)
    expect(db.quotaCalls.map(call => call.cap)).toEqual([51, 51, 3])
  })

  it('isolates paid capacity by Space, meter and effective dates, ignoring invalid grants', async () => {
    db.spaces[1]!.plan = 'business'
    grant(51, { space_id: 'space-b' })
    grant(500, { feature_key: 'space_contacts' })
    grant(70, { effective_from: '2100-01-01T00:00:00Z' })
    grant(-1)
    expect(await studioCap('space-b')).toBe(51)
    expect(await studioCap('space-a')).toBe(3)
    for (let i = 0; i < 3; i++) seedCode()
    expect(await add()).toEqual({ error: AT_LIMIT(3) })
    expect(db.inserts).toHaveLength(0)
  })

  it('keeps a waived Space unmetered in both studio and writer', async () => {
    db.spaces[0]!.limits_waived = true
    for (let i = 0; i < 3; i++) seedCode()
    expect(await studioCap('space-a')).toBeNull()
    expect(await add()).toHaveProperty('data')
    expect(db.quotaCalls).toEqual([{ cap: null }])
  })
})

it.each(['suspended', 'archived'])('denies even the owner all Space QR operations when %s', async status => {
  currentProfileId = 'owner-a'
  spaceStatus = status
  seedCode()
  db.scans.push({ qr_code_id: 'code-0', profile_id: null, scanned_at: 'x', medium: 'qr' })
  expect(await listSpaceCodes('space-a')).toEqual([])
  expect(await listSpaceScanRows('space-a')).toEqual([])
  expect(await setCodeSplash('code-0', null)).toHaveProperty('error')
  expect(await createSpaceCode('space-a', { title: 'X', targetUrl: '/x' })).toHaveProperty('error')
  expect(db.quotaCalls).toEqual([])
  expect(db.updates).toEqual([])
})
it('prevents staff preview from granting writes without a local seat', async () => {
  seedCode()
  currentWebRole = 'janitor'
  editableSpaceId = null
  expect(await listSpaceCodes('space-a')).toHaveLength(1)
  expect(await setCodeSplash('code-0', null)).toHaveProperty('error')
  expect(await createSpaceCode('space-a', { title: 'X', targetUrl: '/x' })).toHaveProperty('error')
  expect(db.updates).toEqual([])
  expect(db.quotaCalls).toEqual([])
})

it('keeps a printed slug and splash assets through an operator heading edit',async()=>{
  const splash={heading:'Before',blurb:'Visit us',imageUrl:'https://example.org/photo.jpg',
    links:[{label:'Book',url:'https://example.org/book'},{label:'Visit',url:'https://example.org/visit'}]}
  seedCode({id:'code-a',slug:'printed',splash})
  const [code]=await listSpaceCodes('space-a')
  expect(code.splash).toEqual(splash)
  await setCodeSplash(code.id,{...code.splash!,heading:'After'})
  expect(db.updates[0].patch).toEqual({splash:{...splash,heading:'After'}})
  expect(db.codes[0].slug).toBe('printed')
})
