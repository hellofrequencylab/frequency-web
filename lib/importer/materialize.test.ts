import { describe, it, expect, beforeEach, vi } from 'vitest'

// SEEDING contract (P0, docs/BUSINESS-IMPORTER.md §8 DoD). materializeBusiness provisions a
// draft/unlisted Space, writes profileData + profileLayout + accent, seeds availability / faqs /
// events bound to the space_id, and is idempotent on re-run. The DB is a small in-memory mock of the
// admin client so this runs with ZERO real DB and ZERO AI, exactly like the webhook/route tests.
//
// This mock stands in for the ONE integration seam the spec flags: a live-DB round-trip (a real
// Space renders at /spaces/[slug]). The mock asserts the exact table writes; a follow-up db-test
// (test:rls harness) would prove the render end to end.

// A tiny in-memory store keyed by table. Rows carry a synthetic id.
const H = vi.hoisted(() => {
  interface Row {
    id: string
    [k: string]: unknown
  }
  const tables: Record<string, Row[]> = {
    spaces: [],
    space_members: [],
    space_availability: [],
    space_faqs: [],
    events: [],
    profiles: [],
  }
  let seq = 0
  const nextId = () => `id-${++seq}`

  function reset() {
    for (const k of Object.keys(tables)) tables[k] = []
    seq = 0
    // Seed a root space so loadRootSpaceId / rootEntityId resolve.
    tables.spaces.push({ id: 'root-space', type: 'root', entity_id: 'root-entity', slug: 'root' })
    // Seed the demo owner profile so the Spotlight dressing can update meta.
    tables.profiles.push({ id: 'owner-1', meta: {} })
  }

  return { tables, nextId, reset }
})

// A chainable query builder over one table. Supports the exact call shapes materialize.ts uses.
function makeBuilder(table: string) {
  const rows = () => H.tables[table]
  const filters: Array<{ col: string; val: string }> = []
  const applyFilters = () =>
    rows().filter((r) => filters.every((f) => (r as Record<string, unknown>)[f.col] === f.val))

  const builder: Record<string, unknown> = {
    insert(payload: Record<string, unknown> | Record<string, unknown>[]) {
      const list = Array.isArray(payload) ? payload : [payload]
      const inserted = list.map((p) => {
        const row = { id: H.nextId(), ...p }
        rows().push(row as { id: string })
        return row
      })
      // Support BOTH `await insert(...)` and `insert(...).select().maybeSingle()`.
      const result = { data: inserted, error: null }
      const thenable = {
        select: () => ({
          maybeSingle: async () => ({ data: inserted[0] ?? null, error: null }),
          single: async () => ({ data: inserted[0] ?? null, error: null }),
        }),
        then: (resolve: (v: typeof result) => unknown) => resolve(result),
      }
      return thenable
    },
    update(patch: Record<string, unknown>) {
      return {
        // `await update(p).eq(c, v)` writes every match; `update(p).eq(c, v).is(c2, null).select()` is the
        // compare-and-set shape (SEC-068): it writes only rows whose c2 is still null and returns them.
        eq: (col: string, val: string) => {
          const write = (extra?: (r: Record<string, unknown>) => boolean) => {
            const hit = rows().filter((r) => (r as Record<string, unknown>)[col] === val && (!extra || extra(r as Record<string, unknown>)))
            for (const r of hit) Object.assign(r, patch)
            return hit
          }
          return {
            then: (resolve: (v: { error: null }) => unknown) => {
              write()
              return Promise.resolve(resolve({ error: null }))
            },
            is: (isCol: string, _null: null) => ({
              select: async () => ({ data: write((r) => r[isCol] == null), error: null }),
            }),
          }
        },
      }
    },
    delete() {
      return {
        eq: async (col: string, val: string) => {
          H.tables[table] = rows().filter((r) => (r as Record<string, unknown>)[col] !== val)
          return { error: null }
        },
      }
    },
    select() {
      const chain: Record<string, unknown> = {
        eq(col: string, val: string) {
          filters.push({ col, val })
          return chain
        },
        maybeSingle: async () => ({ data: applyFilters()[0] ?? null, error: null }),
        single: async () => ({ data: applyFilters()[0] ?? null, error: null }),
      }
      return chain
    },
  }
  return builder
}

// merge_profile_meta (scan2 L6-09) + merge_profile_meta_path (LIVE-171): dressSpotlight merges ONLY
// what it owns server-side instead of writing the whole meta blob: its own `entityGrid` key whole,
// and `enabled` INSIDE the shared `spotlight` key. The fake applies the same shallow merges over the
// profiles row and records every call so the test can pin what was sent.
const metaMerges: Array<{ rpc: string; profileId: string; path?: string[]; patch: Record<string, unknown> }> = []
async function fakeMergeProfileMeta(
  name: string,
  args: { p_profile_id: string; p_patch: Record<string, unknown>; p_path?: string[] },
) {
  if (name !== 'merge_profile_meta' && name !== 'merge_profile_meta_path') {
    return { data: null, error: { message: `unknown rpc ${name}` } }
  }
  const row = H.tables.profiles.find((p) => p.id === args.p_profile_id) as { meta?: Record<string, unknown> } | undefined
  if (!row) return { data: null, error: { message: 'profile not found' } }
  if (name === 'merge_profile_meta_path') {
    const key = args.p_path![0]
    const sub = (row.meta?.[key] ?? {}) as Record<string, unknown>
    row.meta = { ...(row.meta ?? {}), [key]: { ...sub, ...args.p_patch } }
  } else {
    row.meta = { ...(row.meta ?? {}), ...args.p_patch }
  }
  metaMerges.push({ rpc: name, profileId: args.p_profile_id, path: args.p_path, patch: args.p_patch })
  return { data: row.meta, error: null }
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => makeBuilder(t),
    rpc: fakeMergeProfileMeta,
  }),
}))

// getSpaceById / loadRootSpaceId read the mocked spaces table and map to the Space shape the
// materializer needs (id / ownerProfileId / preferences).
// patchSpacePreferences stands in for set_space_preferences (LIVE-2351): each top-level key in the patch is
// set in place, a null deletes its key, every other key is left as stored. Calls are recorded, and a test
// can set `Prefs.beforePatch` to land a "concurrent" save between the materializer's read and its write.
const Prefs = vi.hoisted(() => ({
  patches: [] as Array<{ spaceId: string; patch: Record<string, unknown> }>,
  beforePatch: null as null | ((spaceId: string) => void),
  refuse: false,
}))
vi.mock('@/lib/spaces/store', () => ({
  patchSpacePreferences: async (spaceId: string, patch: Record<string, unknown>) => {
    // SEC-082: the seed lease (one key, seedLeaseUntil) is its own patch; `refuse` and `patches` are about
    // the importer's content patch, so the lease passes through and is not recorded.
    const lease = Object.keys(patch).length === 1 && 'seedLeaseUntil' in patch
    if (!lease) Prefs.beforePatch?.(spaceId)
    if (Prefs.refuse && !lease) return false
    const row = H.tables.spaces.find((r) => r.id === spaceId)
    if (!row) return false
    const prefs = { ...((row.preferences as Record<string, unknown>) ?? {}) }
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete prefs[k]
      else prefs[k] = v
    }
    row.preferences = prefs
    if (!lease) Prefs.patches.push({ spaceId, patch })
    return true
  },
  loadRootSpaceId: async () => 'root-space',
  getSpaceById: async (id: string) => {
    const row = H.tables.spaces.find((r) => r.id === id)
    if (!row) return null
    return {
      id: row.id as string,
      slug: row.slug as string,
      ownerProfileId: (row.owner_profile_id as string) ?? null,
      // The identity columns the edit-wins diff reads off the live Space (mapSpace projects these).
      name: (row.name as string) ?? '',
      tagline: (row.tagline as string | null) ?? null,
      brandName: (row.brand_name as string | null) ?? null,
      brandAccent: (row.brand_accent as string | null) ?? null,
      coverImageUrl: (row.cover_image_url as string | null) ?? null,
      preferences: (row.preferences as unknown) ?? {},
    }
  },
}))

// Whether the real owner has claimed the Space; a claimed Space must never be re-seeded.
const Claim = vi.hoisted(() => ({
  claimed: new Set<string>(),
  /** When set, decides each claim read (a claim landing part way through a re-apply). */
  onRead: null as ((id: string) => boolean) | null,
}))
vi.mock('@/lib/spaces/claim', () => ({
  SEED_LEASE_KEY: 'seedLeaseUntil',
  isSpaceClaimed: async (id: string) => (Claim.onRead ? Claim.onRead(id) : Claim.claimed.has(id)),
}))

// The shared birth steps read the operator's tool defaults and write bundles/stages; the seeder's
// own test stubs them (they are covered by lib/spaces/provision-core.test.ts).
vi.mock('@/lib/spaces/provision-core', () => ({
  spaceBirthConfig: async () => ({ modeVariant: null, entitlements: {}, featureRoles: {}, presetId: null, preferences: {} }),
  finishSpaceBirth: async () => {},
}))

// addSpaceMember writes a space_members row (bound to space_id), like the real store.
vi.mock('@/lib/spaces/membership', () => ({
  addSpaceMember: async (input: { spaceId: string; profileId: string; role?: string; status?: string }) => {
    H.tables.space_members.push({
      id: H.nextId(),
      space_id: input.spaceId,
      profile_id: input.profileId,
      role: input.role ?? 'viewer',
      status: input.status ?? 'active',
    })
    return { id: 'membership' }
  },
}))

// The business_intake store is mocked so applyIntake reads a controllable row; materializeBusiness
// still runs FOR REAL against the in-memory admin harness above, so we assert the true DB writes.
const intakeStore = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, applied: [] as string[] }))
vi.mock('./store', () => ({
  getIntake: async () => intakeStore.row,
  markApplied: async (id: string) => {
    intakeStore.applied.push(id)
    return true
  },
  setStatus: async () => true,
}))

// The staging sweep (LIVE-120, ADR-1251) is a collaborator with its own tests; here we only pin that
// an apply asks for it, in `materialized` mode, with the draft it must keep the live URLs from.
const stagingSweeps = vi.hoisted(() => [] as { intakeId: string; mode: string; keepFrom: unknown }[])
vi.mock('./harvest/staging-lifecycle', () => ({
  sweepIntakeStaging: async (intakeId: string, opts: { mode: string; keepFrom?: unknown }) => {
    stagingSweeps.push({ intakeId, mode: opts.mode, keepFrom: opts.keepFrom })
    return { removed: 0, kept: 0 }
  },
}))

import { materializeBusiness, applyIntake } from './materialize'
import { wellnessStudioFixture } from './fixtures/wellness-studio'
import { coerceExtraction } from './extract/coerce'

beforeEach(() => {
  H.reset()
})

describe('materializeBusiness — create', () => {
  it('provisions a draft/unlisted business Space and seats the owner', async () => {
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    expect(res.ok).toBe(true)
    expect(res.seeded?.createdSpace).toBe(true)

    const space = H.tables.spaces.find((s) => s.id === res.spaceId)
    expect(space).toBeTruthy()
    expect(space!.type).toBe('business')
    expect(space!.slug).toBe('still-water-wellness')
    expect(space!.status).toBe('active')
    expect(space!.visibility).toBe('private') // demo posture: unlisted/draft
    expect(space!.owner_profile_id).toBe('owner-1')
    expect(space!.brand_accent).toBe('--color-signal')
    expect((space!.preferences as Record<string, unknown>).isDemo).toBe(true)
    // websitePublished stays UNSET (draft) until an operator flips live.
    expect((space!.preferences as Record<string, unknown>).websitePublished).toBeUndefined()

    // Owner is seated as an admin member, bound to the new space.
    const seat = H.tables.space_members.find((m) => m.space_id === res.spaceId)
    expect(seat).toMatchObject({ profile_id: 'owner-1', role: 'admin', status: 'active' })
  })

  it('writes profileData (contact/hours/socials/offerings/rating) and a profileLayout', async () => {
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const space = H.tables.spaces.find((s) => s.id === res.spaceId)!
    const prefs = space.preferences as Record<string, unknown>
    const profileData = prefs.profileData as Record<string, unknown>
    expect(profileData.phone).toBe('(503) 555-0142')
    expect(profileData.hours).toContain('Mon to Fri')
    expect((profileData.offerings as unknown[]).length).toBe(3)
    expect(profileData.rating).toBe('4.9')

    const layout = prefs.profileLayout as { rows?: Array<{ cells: string[][] }>; content?: Record<string, unknown> }
    expect(layout.rows?.length).toBeGreaterThan(0)
    const placed = (layout.rows ?? []).flatMap((r) => r.cells.flat())
    expect(placed).toContain('photoHero')
    expect(placed).toContain('offerings')
    expect(placed).toContain('contact')
    expect(layout.content?.photoHero).toBeTruthy()
  })

  it('seeds availability windows, faqs, and events bound to the space_id', async () => {
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    expect(res.seeded?.availabilityWindows).toBe(2)
    expect(res.seeded?.faqs).toBe(2)
    expect(res.seeded?.events).toBe(1)

    // Every record is stamped with the target space_id (tenancy).
    expect(H.tables.space_availability.every((r) => r.space_id === res.spaceId)).toBe(true)
    expect(H.tables.space_faqs.every((r) => r.space_id === res.spaceId)).toBe(true)
    const ev = H.tables.events.find((e) => e.space_id === res.spaceId)!
    expect(ev).toBeTruthy()
    expect(ev.host_id).toBe('owner-1')
    expect(ev.scope_type).toBe('standalone')
    expect(ev.scope_id).toBe('owner-1') // self-reference satisfies NOT NULL scope_id
    expect(ev.status).toBe('published')
  })

  it('fails cleanly on a draft with no usable name', async () => {
    const res = await materializeBusiness({ name: '', type: 'business' }, { kind: 'create', ownerProfileId: 'owner-1' })
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/name or slug/i)
    expect(H.tables.spaces.filter((s) => s.type === 'business')).toHaveLength(0)
  })

  it('appends a numeric suffix when the slug is already taken', async () => {
    const first = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const second = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    expect(first.slug).toBe('still-water-wellness')
    expect(second.slug).toBe('still-water-wellness-2')
  })
})

describe('materializeBusiness — idempotent re-run (update)', () => {
  it('re-applies onto the same Space without duplicating records', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!

    const availAfterCreate = H.tables.space_availability.length
    const faqsAfterCreate = H.tables.space_faqs.length
    const eventsAfterCreate = H.tables.events.length
    expect(availAfterCreate).toBe(2)
    expect(faqsAfterCreate).toBe(2)
    expect(eventsAfterCreate).toBe(1)

    // A claimed Space is refused before any write (counts below are unchanged by the refusal).
    Claim.claimed.add(spaceId)
    const refused = await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })
    expect(refused.ok).toBe(false)
    expect(H.tables.space_faqs.filter((r) => r.space_id === spaceId).length).toBe(faqsAfterCreate)
    Claim.claimed.delete(spaceId)

    // Re-run against the SAME space (update target).
    const rerun = await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })
    expect(rerun.ok).toBe(true)
    expect(rerun.spaceId).toBe(spaceId)

    // Availability + faqs are delete-then-insert: counts stay the same, no duplication.
    expect(H.tables.space_availability.filter((r) => r.space_id === spaceId).length).toBe(2)
    expect(H.tables.space_faqs.filter((r) => r.space_id === spaceId).length).toBe(2)
    // Events are matched by (space_id, slug): the same event is not re-inserted.
    expect(H.tables.events.filter((e) => e.space_id === spaceId).length).toBe(1)
    expect(rerun.seeded?.events).toBe(1) // reported as seeded (idempotent), not duplicated

    // Exactly one business space exists (the re-run did not create a second).
    expect(H.tables.spaces.filter((s) => s.type === 'business').length).toBe(1)
  })
})

describe('materializeBusiness — a claim that lands mid re-apply (SEC-068)', () => {
  it('an owner who claims between the check and the write keeps their Space untouched', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!
    const space = H.tables.spaces.find((r) => r.id === spaceId) as Record<string, unknown>
    space.name = 'Owner renamed it'
    const faqsBefore = H.tables.space_faqs.filter((r) => r.space_id === spaceId).map((r) => r.id)

    // The pre-check still reads unclaimed (the claim lands after it), but the row is claimed by write time.
    space.claimed_at = '2026-12-28T00:00:00Z'
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })

    expect(res.ok).toBe(false)
    expect(space.name).toBe('Owner renamed it')
    expect(H.tables.space_faqs.filter((r) => r.space_id === spaceId).map((r) => r.id)).toEqual(faqsBefore)
  })

  it('stops before replacing FAQs when the claim lands after the identity write', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!
    const faqsBefore = H.tables.space_faqs.filter((r) => r.space_id === spaceId).map((r) => r.id)
    let reads = 0
    // Unclaimed at the pre-check, claimed from the first re-check on.
    Claim.onRead = (id) => id === spaceId && ++reads > 1
    try {
      const res = await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })
      expect(res.ok).toBe(false)
      expect(H.tables.space_faqs.filter((r) => r.space_id === spaceId).map((r) => r.id)).toEqual(faqsBefore)
    } finally {
      Claim.onRead = null
    }
  })
})

// LOCK LAYOUT (ADR-1038): an operator who hand-tuned a seeded page can hold its block arrangement
// through a re-seed. Copy, photos and live data still refresh; only preferences.profileLayout is held.
describe('materializeBusiness — lock layout on a re-apply', () => {
  const prefsOf = (spaceId: string) =>
    H.tables.spaces.find((s) => s.id === spaceId)!.preferences as Record<string, unknown>

  it('keeps the operator arrangement when locked, and still refreshes the data around it', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!

    // Stand in for an operator who rearranged the page by hand after the seed.
    const handTuned = { rows: [{ id: 'r0', columns: 1 as const, cells: [['about']] }] }
    const before = prefsOf(spaceId)
    H.tables.spaces.find((s) => s.id === spaceId)!.preferences = { ...before, profileLayout: handTuned }

    const rerun = await materializeBusiness(
      wellnessStudioFixture,
      { kind: 'update', spaceId },
      { verificationPolicy: 'allow', lockLayout: true },
    )
    expect(rerun.ok).toBe(true)

    const after = prefsOf(spaceId)
    expect(after.profileLayout).toEqual(handTuned)
    // The lock is layout-only: the profile data around it was still re-seeded.
    expect((after.profileData as Record<string, unknown>).phone).toBe('(503) 555-0142')
  })

  it('replaces the arrangement when NOT locked (the default)', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!
    const handTuned = { rows: [{ id: 'r0', columns: 1 as const, cells: [['about']] }] }
    const before = prefsOf(spaceId)
    H.tables.spaces.find((s) => s.id === spaceId)!.preferences = { ...before, profileLayout: handTuned }

    await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })
    expect(prefsOf(spaceId).profileLayout).not.toEqual(handTuned)
  })

  it('never overwrites a stored node document, locked or not', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!
    const native = {
      rows: [{ id: 'r0', columns: 1 as const, cells: [[{ nid: 'nabcdef1', type: 'about', content: { text: 'Authored' } }]] }],
      bench: [],
    }
    const before = prefsOf(spaceId)
    H.tables.spaces.find((s) => s.id === spaceId)!.preferences = { ...before, profileLayout: native }

    await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })
    expect(prefsOf(spaceId).profileLayout).toEqual(native)
  })

  it('cannot leave a Space with no page: the lock is a no-op when there is no layout yet', async () => {
    const res = await materializeBusiness(
      wellnessStudioFixture,
      { kind: 'create', ownerProfileId: 'owner-1' },
      { verificationPolicy: 'allow', lockLayout: true },
    )
    const layout = prefsOf(res.spaceId!).profileLayout as { rows?: unknown[] }
    expect(layout?.rows?.length).toBeGreaterThan(0)
  })
})

describe('materializeBusiness — Spotlight demo dressing (optional)', () => {
  it('writes a member grid layout and enables Spotlight for the demo owner', async () => {
    const res = await materializeBusiness(
      wellnessStudioFixture,
      { kind: 'create', ownerProfileId: 'owner-1' },
      { demoOwnerProfileId: 'owner-1' },
    )
    expect(res.seeded?.spotlightDressed).toBe(true)
    const owner = H.tables.profiles.find((p) => p.id === 'owner-1')!
    const meta = owner.meta as Record<string, unknown>
    // The dressing sent ONLY what it owns: its `entityGrid` key whole, and `enabled` INSIDE the shared
    // `spotlight` key (scan2 L6-09, then LIVE-171). Nothing of `spotlight` was read and re-sent.
    const merges = metaMerges.filter((m) => m.profileId === 'owner-1')
    expect(merges.map((m) => [m.rpc, m.path ?? null, Object.keys(m.patch)])).toEqual([
      ['merge_profile_meta', null, ['entityGrid']],
      ['merge_profile_meta_path', ['spotlight'], ['enabled']],
    ])
    expect((meta.spotlight as Record<string, unknown>).enabled).toBe(true)
    const grid = meta.entityGrid as { rows?: Array<{ cells: string[][] }>; content?: Record<string, unknown> }
    expect(grid.rows?.[0].cells[0]).toEqual(['links'])
    expect(grid.content?.links).toBeTruthy()
  })

  it('does not dress Spotlight when no demo owner is given', async () => {
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    expect(res.seeded?.spotlightDressed).toBe(false)
  })
})

// ── Commercial-fact gate: the materializer as an INDEPENDENT second gate (findings #3, #4) ──

describe('materializeBusiness — fail-closed default + ledger gate', () => {
  // REGRESSION (finding #4): with NO verificationPolicy and NO ledger, the default is 'withhold',
  // so a direct call that forgets the flag cannot leak a commercial fact.
  it('defaults to WITHHOLD when neither policy nor ledger is given', async () => {
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' })
    const space = H.tables.spaces.find((s) => s.id === res.spaceId)!
    const profileData = (space.preferences as Record<string, unknown>).profileData as Record<string, unknown>
    expect(profileData.phone).toBeUndefined()
    expect(profileData.address).toBeUndefined()
    expect(profileData.hours).toBeUndefined()
    expect(profileData.rating).toBeUndefined()
    // offering prices (and their priceModel/currency) are withheld too.
    for (const o of profileData.offerings as Record<string, unknown>[]) {
      expect(o.price).toBeUndefined()
      expect(o.priceModel).toBeUndefined()
      expect(o.currency).toBeUndefined()
    }
  })

  // REGRESSION (finding #3): a LEDGER drives a per-field re-derivation, independent of splitVerified.
  // A verified fact publishes (the verified path is alive); an uncleared fact on the same ledger is
  // withheld, even though the caller passed no coarse 'withhold' flag.
  it('publishes only the verified fields from the ledger (verified path revived)', async () => {
    const ledger = {
      'contact.phone': [{ kind: 'fact' as const, confidence: 0.9, verifiedBy: 'auto' as const, snippet: '(503) 555-0142' }],
      // address is inferred (never verified) -> withheld even though the draft carries it
      'contact.address': [{ kind: 'inferred' as const, confidence: 0.4 }],
      'offerings[0].price': [{ kind: 'fact' as const, confidence: 0.9, verifiedBy: 'auto' as const, snippet: '22' }],
    }
    const res = await materializeBusiness(
      wellnessStudioFixture,
      { kind: 'create', ownerProfileId: 'owner-1' },
      { ledger },
    )
    const space = H.tables.spaces.find((s) => s.id === res.spaceId)!
    const profileData = (space.preferences as Record<string, unknown>).profileData as Record<string, unknown>
    expect(profileData.phone).toBe('(503) 555-0142') // verified -> published
    expect(profileData.address).toBeUndefined() //        uncleared -> withheld
    const offerings = profileData.offerings as Record<string, unknown>[]
    expect(offerings[0].price).toBe(22) // verified offering price -> published
    expect(offerings[1].price).toBeUndefined() // no ledger entry -> withheld
  })

  // The ledger overrides an explicit verificationPolicy (per-field re-derivation is stronger).
  it('lets the ledger override a coarse verificationPolicy', async () => {
    const ledger = {
      'contact.phone': [{ kind: 'fact' as const, confidence: 0.9, verifiedBy: 'auto' as const, snippet: '(503) 555-0142' }],
    }
    const res = await materializeBusiness(
      wellnessStudioFixture,
      { kind: 'create', ownerProfileId: 'owner-1' },
      { verificationPolicy: 'allow', ledger },
    )
    const space = H.tables.spaces.find((s) => s.id === res.spaceId)!
    const profileData = (space.preferences as Record<string, unknown>).profileData as Record<string, unknown>
    expect(profileData.phone).toBe('(503) 555-0142') // verified
    expect(profileData.address).toBeUndefined() //        not in ledger -> withheld (ledger wins over allow)
  })
})

// ── applyIntake: reads the row's LEDGER and materializes with a per-field gate (findings #3/#4) ──

describe('applyIntake — ledger-driven per-field gate end to end', () => {
  it('publishes a verified fact and withholds an uncleared one from the same intake ledger', async () => {
    intakeStore.row = {
      id: 'intake-1',
      createdBy: 'owner-1',
      status: 'review',
      inputs: { consent: { isDemo: true } },
      draft: {
        name: 'Ledger Cafe',
        type: 'business',
        contact: { address: '9 Verified Way', phone: '555-0000' },
        offerings: [{ title: 'Latte', price: 5, currency: 'USD', priceModel: 'fixed' }],
      },
      ledger: {
        'contact.address': [{ kind: 'fact', confidence: 0.9, verifiedBy: 'auto', snippet: '9 Verified Way' }],
        // phone + the offering price are NOT verified -> must be withheld
        'contact.phone': [{ kind: 'inferred', confidence: 0.4 }],
        'offerings[0].price': [{ kind: 'generated', confidence: 0.3 }],
      },
      targetSpaceId: null,
    }
    const res = await applyIntake('intake-1')
    expect(res.ok).toBe(true)
    const space = H.tables.spaces.find((s) => s.id === res.spaceId)!
    const profileData = (space.preferences as Record<string, unknown>).profileData as Record<string, unknown>
    expect(profileData.address).toBe('9 Verified Way') // verified -> published (verified path alive)
    expect(profileData.phone).toBeUndefined() //           uncleared -> withheld
    const offerings = profileData.offerings as Record<string, unknown>[]
    expect(offerings[0].price).toBeUndefined() //          unverified price -> withheld
    expect(offerings[0].priceModel).toBeUndefined() //     ...and its priceModel/currency too (#1)
    expect(offerings[0].currency).toBeUndefined()
    expect(offerings[0].title).toBe('Latte') // non-commercial survives
    expect(intakeStore.applied).toContain('intake-1')
  })

  it('sweeps the staging prefix AFTER the apply, keeping what the draft still publishes (LIVE-120)', async () => {
    stagingSweeps.length = 0
    const draft = {
      name: 'Staged Cafe',
      type: 'business',
      media: { heroPath: 'https://x.supabase.co/storage/v1/object/public/site-media/importer/intake-2/hero-1.jpg' },
    }
    intakeStore.row = { id: 'intake-2', createdBy: 'owner-1', status: 'review', inputs: {}, draft, ledger: {}, targetSpaceId: null }
    const res = await applyIntake('intake-2')
    expect(res.ok).toBe(true)
    expect(stagingSweeps).toHaveLength(1)
    expect(stagingSweeps[0]).toMatchObject({ intakeId: 'intake-2', mode: 'materialized' })
    // The keep set is derived from the row the apply published, so a referenced hero survives.
    expect(JSON.stringify(stagingSweeps[0].keepFrom)).toContain('importer/intake-2/hero-1.jpg')
    // The Space stores that URL as-is (mapIdentity): deleting it would break the live cover.
    const space = H.tables.spaces.find((s) => s.id === res.spaceId)!
    expect(space.cover_image_url).toBe(draft.media.heroPath)
  })

  it('does not sweep when the apply is refused', async () => {
    stagingSweeps.length = 0
    intakeStore.row = { id: 'y', createdBy: 'owner-1', status: 'researching', inputs: {}, draft: { name: 'Y' }, ledger: {}, targetSpaceId: null }
    await applyIntake('y')
    expect(stagingSweeps).toHaveLength(0)
  })

  it('refuses to apply from a mid-research status', async () => {
    intakeStore.row = { id: 'x', createdBy: 'owner-1', status: 'researching', inputs: {}, draft: { name: 'X' }, ledger: {}, targetSpaceId: null }
    const res = await applyIntake('x')
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/not ready to apply/i)
  })
})


it('manual Apply writes source quotes or human edits, never rejected extraction prose', async () => {
  const quote = 'We meet in our neighborhood studio.'
  const result = coerceExtraction({
    about: {value:'INVENTED ABOUT',kind:'generated'},
    tagline: {value:'INVENTED TAGLINE',kind:'generated'},
    offerings: [{title:{value:'Actual class'},blurb:{value:'INVENTED OFFERING',kind:'generated'}}],
    faq: [{q:'INVENTED QUESTION',a:'INVENTED ANSWER'}],
    events: [{title:'INVENTED EVENT',blurb:'INVENTED EVENT BLURB',startsAt:'2026-11-01T12:00:00Z'}],
    story: {value:quote,kind:'fact',snippet:quote,sourceUrl:'https://owner.test/about'},
  },[{id:'source',kind:'page',url:'https://owner.test/about',fetchedAt:'now',text:quote}],'Owner Studio')
  expect(H.tables.spaces.filter(row => row.id !== 'root-space')).toHaveLength(0)
  const applied = await materializeBusiness(result.draft,{kind:'create',ownerProfileId:'owner-1'},{verificationPolicy:'allow'})
  expect(applied.ok).toBe(true)
  expect(JSON.stringify(H.tables.spaces)).toContain(quote)
  expect(JSON.stringify(H.tables)).not.toContain('INVENTED')
  result.draft.about = 'I wrote this myself.'
  result.draft.tagline = 'Human headline'
  result.draft.offerings![0].blurb = 'Human offering description'
  result.draft.faq = [{q:'Human question?',a:'Human answer'}]
  result.draft.events = [{title:'Human event title',blurb:'Human event description',startsAt:'2026-11-01T12:00:00Z'}]
  const manual = await materializeBusiness(result.draft,{kind:'update',spaceId:applied.spaceId!},{verificationPolicy:'allow'})
  expect(manual.ok).toBe(true)
  expect(JSON.stringify(H.tables.spaces)).toContain('I wrote this myself.')
  for (const words of ['Human headline','Human offering description','Human question?','Human answer','Human event title','Human event description']) expect(JSON.stringify(H.tables)).toContain(words)
  expect(JSON.stringify(H.tables)).not.toContain('INVENTED')
})

// KEY-SCOPED WRITE (LIVE-2351): the re-seed sends only the preference keys it changes, so a key another
// console saved between the materializer's read and its write (a Spotlight publish) is never turned back.
describe('materializeBusiness — preferences are a key-scoped patch', () => {
  beforeEach(() => {
    Prefs.patches.length = 0
    Prefs.beforePatch = null
    Prefs.refuse = false
  })

  it('keeps a key saved meanwhile and never sends keys it did not change', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const spaceId = created.spaceId!
    const row = H.tables.spaces.find((s) => s.id === spaceId)!
    // A stale stored profile (so the re-seed has something to change) plus a key the importer never owns.
    const { profileData: _stale, ...rest } = row.preferences as Record<string, unknown>
    void _stale
    row.preferences = { ...rest, mode: 'studio' }
    Prefs.patches.length = 0
    Prefs.beforePatch = (id) => {
      const r = H.tables.spaces.find((s) => s.id === id)!
      r.preferences = { ...(r.preferences as Record<string, unknown>), spotlight: { enabled: true } }
    }

    const rerun = await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId }, { verificationPolicy: 'allow' })
    expect(rerun.ok).toBe(true)

    expect(Prefs.patches.length).toBe(1)
    const sent = Object.keys(Prefs.patches[0].patch)
    expect(sent).toContain('profileData')
    expect(sent).not.toContain('mode')
    expect(sent).not.toContain('isDemo')
    expect(sent).not.toContain('spotlight')
    expect(sent).not.toContain('profileLayout')
    const prefs = row.preferences as Record<string, unknown>
    expect(prefs.spotlight).toEqual({ enabled: true })
    expect(prefs.mode).toBe('studio')
    expect(prefs.isDemo).toBe(true)
    expect((prefs.profileData as Record<string, unknown>).phone).toBe('(503) 555-0142')
    // SEC-082: the re-seed released its lease when it finished.
    expect(prefs.seedLeaseUntil).toBeUndefined()
  })

  it('reports nothing written when the patch is refused', async () => {
    const created = await materializeBusiness(wellnessStudioFixture, { kind: 'create', ownerProfileId: 'owner-1' }, { verificationPolicy: 'allow' })
    const row = H.tables.spaces.find((s) => s.id === created.spaceId)!
    const { profileData: _stale, ...rest } = row.preferences as Record<string, unknown>
    void _stale
    row.preferences = rest
    Prefs.patches.length = 0
    Prefs.refuse = true
    const res = await materializeBusiness(wellnessStudioFixture, { kind: 'update', spaceId: created.spaceId! }, { verificationPolicy: 'allow' })
    expect(Prefs.patches.length).toBe(0)
    expect(res.seeded?.profileData).toBe(false)
    expect(res.seeded?.siteDoc).toBe(false)
  })
})
