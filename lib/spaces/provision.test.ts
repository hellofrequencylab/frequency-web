import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ENTITY-SPACES-BUILD Wave B (Epic 1.6) — createSpace provisioning guards. Locked here, all
// network-free (the supabase admin client + auth + redirect + membership seam are mocked):
//   1. PERMISSION: an anonymous caller (no profile id) is rejected, no row written.
//   2. TYPE: only a registered blueprint type provisions; an unknown type is rejected.
//   3. SLUG: an unsafe slug is rejected (isSafeSlug); a colliding slug returns a friendly fail and
//      writes nothing.
//   4. HAPPY PATH: a valid request inserts the row (active/free/{}/owner/network) at the blueprint
//      skin, seats the caller as an admin member, and redirects a console Space into its SETUP walk
//      (ADR-1733), whose finish is the Circles manager LIVE-261 chose (hosting, never the console's
//      CRM command center). The landing rule itself is pinned in lib/spaces/setup.test.ts.

// ── Mock the caller identity ──────────────────────────────────────────────────────────────
let currentProfileId: string | null = 'owner-0000-4000-a000-000000000own'
vi.mock('@/lib/auth', () => ({
  getMyProfileId: async () => currentProfileId,
}))

// ── Mock the membership seam (spy on the owner-seat write) ──────────────────────────────────
// Keep the PURE membership helpers real (the type-defaults seed path imports isSpaceRole / SPACE_ROLES
// via lib/spaces/functions, per-space-roles Phase 2); override only addSpaceMember to spy the owner-seat.
const addSpaceMember = vi.fn(async (input: Record<string, unknown>) => ({ id: 'm1', input }))
vi.mock('./membership', async (orig) => ({
  ...(await orig<typeof import('./membership')>()),
  addSpaceMember: (input: Record<string, unknown>) => addSpaceMember(input),
}))

// ── Pass the governed create layer through (ADR-988, ADR-1249) ─────────────────────────────
// The layer is exercised in lib/ai/vera/create-entity.propose-and-confirm.test.ts; here the commit
// runs as-is so these guards keep measuring provisioning, not governance.
vi.mock('@/lib/ai/vera/create-entity', () => ({
  proposeAndConfirmCreate: async ({ commit }: { commit: (input: unknown) => Promise<unknown> }) => {
    try {
      return { data: await commit({ entity: 'space', draft: {}, actorProfileId: 'p', spaceId: null, proposalId: 'a1' }) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'failed' }
    }
  },
}))

// ── Mock redirect (throws a sentinel like the real next/navigation redirect) ────────────────
class RedirectError extends Error {
  constructor(public url: string) {
    super(`REDIRECT:${url}`)
  }
}
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new RedirectError(url)
  },
}))

// ── A chainable admin-client mock over a tiny store: a root space (entity_id) + slug registry ──
const ROOT_ENTITY = 'entity-root-0000-4000-a000-00000000ent'
const store: {
  slugs: Set<string>
  /** Who owns the Space at a taken slug. */
  slugOwner: string | null
  inserts: Record<string, unknown>[]
  profile: Record<string, unknown> | null
  owned: { plan: string | null }[]
} = {
  slugs: new Set(),
  slugOwner: null,
  inserts: [],
  profile: null,
  owned: [],
}

function builder() {
  const state: { selectCols?: string; eqCol?: string; eqVal?: string; insertRow?: Record<string, unknown> } = {}
  const api = {
    select(cols: string) {
      state.selectCols = cols
      return api
    },
    eq(col: string, val: string) {
      state.eqCol = col
      state.eqVal = val
      return api
    },
    insert(row: Record<string, unknown>) {
      state.insertRow = row
      return api
    },
    async maybeSingle() {
      // Root entity lookup: select('entity_id').eq('type','root')
      if (state.selectCols === 'entity_id' && state.eqCol === 'type' && state.eqVal === 'root') {
        return { data: { entity_id: ROOT_ENTITY }, error: null }
      }
      // Slug uniqueness: select('id').eq('slug', <slug>)
      if (state.selectCols === 'id' && state.eqCol === 'slug') {
        return { data: store.slugs.has(state.eqVal ?? '') ? { id: 'existing' } : null, error: null }
      }
      if (state.selectCols === 'owner_profile_id' && state.eqCol === 'slug') {
        return { data: store.slugs.has(state.eqVal ?? '') ? { owner_profile_id: store.slugOwner } : null, error: null }
      }
      // Insert ... .select('id').maybeSingle()
      if (state.insertRow) {
        store.inserts.push(state.insertRow)
        store.slugs.add(String(state.insertRow.slug))
        return { data: { id: 'new-space-id' }, error: null }
      }
      // The billed-Crew read (LIVE-2902): select(BILLED_CREW_COLUMNS).eq('id', <profile>)
      if (state.selectCols === BILLED_CREW_COLUMNS && state.eqCol === 'id') {
        return { data: store.profile, error: null }
      }
      return { data: null, error: null }
    },
    // An awaited chain with no terminal call: the owned-Spaces read, select('plan').eq().eq().
    then(resolve: (v: { data: unknown; error: null }) => unknown) {
      return resolve({ data: state.selectCols === 'plan' ? store.owned : null, error: null })
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => builder() }),
}))

// ── The theme write at birth (LIVE-2058): spy on it, so no Space row is read back ───────────
const applyMegaTheme = vi.fn(async (_spaceId: string, _theme: string) => ({ ok: false as const, error: 'test' }))
vi.mock('@/lib/theme/apply-mega-theme', () => ({ applyMegaTheme: (id: string, theme: string) => applyMegaTheme(id, theme) }))

import { createSpace } from './provision'
import { BILLED_CREW_COLUMNS, NEW_SPACE_NEEDS_CREW_FLAG } from '@/lib/pricing/billed-crew'
import { BETA_CREW_PAYS_UNTIL } from '@/lib/pricing/paying-accounts'
import { ENTITLEMENT_LABEL } from '@/lib/core/entitlement'

beforeEach(() => {
  currentProfileId = 'owner-0000-4000-a000-000000000own'
  store.slugs = new Set()
  store.slugOwner = null
  store.inserts = []
  store.profile = null
  store.owned = []
  addSpaceMember.mockClear()
  applyMegaTheme.mockClear()
})

/** Run createSpace and capture either the returned ActionResult or the redirect URL it threw. */
async function run(input: Parameters<typeof createSpace>[0]): Promise<
  { kind: 'result'; result: Awaited<ReturnType<typeof createSpace>> } | { kind: 'redirect'; url: string }
> {
  try {
    const result = await createSpace(input)
    return { kind: 'result', result }
  } catch (e) {
    if (e instanceof RedirectError) return { kind: 'redirect', url: e.url }
    throw e
  }
}

const VALID = { type: 'business', name: 'River Yoga', slug: 'river-yoga' }

describe('createSpace — permission', () => {
  it('rejects an anonymous caller and writes nothing', async () => {
    currentProfileId = null
    const out = await run(VALID)
    expect(out.kind).toBe('result')
    if (out.kind === 'result') expect('error' in out.result).toBe(true)
    expect(store.inserts).toHaveLength(0)
    expect(addSpaceMember).not.toHaveBeenCalled()
  })
})

describe('createSpace — type validation', () => {
  it('rejects a type with no registered blueprint', async () => {
    const out = await run({ ...VALID, type: 'wizard' })
    expect(out.kind).toBe('result')
    if (out.kind === 'result') expect('error' in out.result).toBe(true)
    expect(store.inserts).toHaveLength(0)
  })
})

describe('createSpace — slug validation', () => {
  it('rejects an unsafe slug (fails isSafeSlug)', async () => {
    const out = await run({ ...VALID, slug: 'River Yoga!' })
    expect(out.kind).toBe('result')
    if (out.kind === 'result') expect('error' in out.result).toBe(true)
    expect(store.inserts).toHaveLength(0)
  })

  it('rejects an empty name', async () => {
    const out = await run({ ...VALID, name: '   ' })
    expect(out.kind).toBe('result')
    if (out.kind === 'result') expect('error' in out.result).toBe(true)
    expect(store.inserts).toHaveLength(0)
  })

  it('returns a friendly fail on a slug collision and writes nothing', async () => {
    store.slugs.add('river-yoga')
    const out = await run(VALID)
    expect(out.kind).toBe('result')
    if (out.kind === 'result') {
      expect('error' in out.result).toBe(true)
      if ('error' in out.result) expect(out.result.error).toMatch(/taken/i)
    }
    expect(store.inserts).toHaveLength(0)
    expect(addSpaceMember).not.toHaveBeenCalled()
  })

  it('opens their own Space when a retry finds it already made (LIVE-4827)', async () => {
    const first = await run(VALID)
    expect(first.kind).toBe('redirect')
    store.slugOwner = String(store.inserts[0].owner_profile_id)
    const again = await run(VALID)
    expect(again.kind === 'result' && again.result).toEqual({
      error: 'You already have a Space at that handle.',
      href: '/spaces/river-yoga',
    })
    expect(store.inserts).toHaveLength(1)
  })
})

describe('createSpace — happy path', () => {
  it('inserts the row, seats the owner as admin, and redirects into SETUP, not the CRM console', async () => {
    const out = await run(VALID)
    expect(out.kind).toBe('redirect')
    if (out.kind === 'redirect') expect(out.url).toBe('/spaces/river-yoga/setup')

    expect(store.inserts).toHaveLength(1)
    const row = store.inserts[0]!
    expect(row).toMatchObject({
      slug: 'river-yoga',
      name: 'River Yoga',
      type: 'business',
      status: 'active',
      entity_id: ROOT_ENTITY, // resolved at runtime, not hardcoded
      plan: 'free',
      network_connected: true,
      visibility: 'network', // default
      owner_profile_id: 'owner-0000-4000-a000-000000000own',
      brand_name: 'River Yoga', // defaults to name
    })
    // The new Space seeds its tool config from the per-type defaults merged over the code defaults
    // (per-space-roles Phase 2). With no operator defaults set, both blobs are empty = pure code
    // defaults, so the Space stands up with exactly today's behavior.
    expect(row.entitlements).toEqual({})
    expect(row.feature_roles).toEqual({})
    expect(typeof row.skin).toBe('string') // the blueprint default skin

    // The owner is seated as an active admin member.
    expect(addSpaceMember).toHaveBeenCalledTimes(1)
    expect(addSpaceMember).toHaveBeenCalledWith({
      spaceId: 'new-space-id',
      profileId: 'owner-0000-4000-a000-000000000own',
      role: 'admin',
      status: 'active',
    })
  })

  it('honors a private visibility choice and a custom brand name', async () => {
    const out = await run({ ...VALID, slug: 'studio', brandName: 'The Studio', visibility: 'private' })
    expect(out.kind).toBe('redirect')
    const row = store.inserts[0]!
    expect(row.visibility).toBe('private')
    expect(row.brand_name).toBe('The Studio')
  })
})

describe('createSpace — directory KIND seed (ADR-887)', () => {
  it('seeds preferences.profileData.kind from the chosen Focus (appointments -> practitioner)', async () => {
    const out = await run({ ...VALID, modeVariant: 'appointments' })
    expect(out.kind).toBe('redirect')
    const row = store.inserts[0]!
    expect(row.mode_variant).toBe('appointments')
    expect(row.preferences).toEqual({ profileData: { kind: 'practitioner' } })
  })

  it('seeds coach for packages and studio for membership (the wizard correspondence)', async () => {
    await run({ ...VALID, slug: 'coach-space', modeVariant: 'packages' })
    await run({ ...VALID, slug: 'gym-space', modeVariant: 'membership' })
    expect(store.inserts[0]!.preferences).toEqual({ profileData: { kind: 'coach' } })
    expect(store.inserts[1]!.preferences).toEqual({ profileData: { kind: 'studio' } })
  })

  it('stores the "How did you hear about us?" answer beside the kind seed (LIVE-808)', async () => {
    await run({ ...VALID, modeVariant: 'appointments', heardAbout: '  A friend or member  ' })
    await run({ ...VALID, slug: 'bare-heard', heardAbout: 'Instagram' })
    await run({ ...VALID, slug: 'skipped-heard', heardAbout: '   ' })
    expect(store.inserts[0]!.preferences).toEqual({ profileData: { kind: 'practitioner' }, heardAbout: 'A friend or member' })
    expect(store.inserts[1]!.preferences).toEqual({ heardAbout: 'Instagram' })
    expect('preferences' in store.inserts[2]!).toBe(false)
  })

  it('seeds nothing with no chosen Focus (the row stays bare, kind reads as the default)', async () => {
    const out = await run(VALID)
    expect(out.kind).toBe('redirect')
    expect('preferences' in store.inserts[0]!).toBe(false)
  })

  it('seeds nothing for a nonprofit Focus (KIND is a Business-shape facet)', async () => {
    const out = await run({ type: 'nonprofit', name: 'River Aid', slug: 'river-aid', modeVariant: 'donations' })
    expect(out.kind).toBe('redirect')
    const row = store.inserts[0]!
    expect(row.mode_variant).toBe('donations')
    expect('preferences' in row).toBe(false)
  })

  it('seeds nothing for a mismatched variant (a nonprofit Focus on a business type is stored null)', async () => {
    const out = await run({ ...VALID, modeVariant: 'donations' })
    expect(out.kind).toBe('redirect')
    const row = store.inserts[0]!
    expect(row.mode_variant).toBeNull()
    expect('preferences' in row).toBe(false)
  })
})

describe('createSpace — the theme a new Space starts in (LIVE-2058)', () => {
  it('starts a Space with no pick in New World, and never on the read fallback', async () => {
    await run(VALID)
    expect(applyMegaTheme).toHaveBeenCalledWith('new-space-id', 'new-world')
  })
  it('keeps the theme the owner picked', async () => {
    await run({ ...VALID, slug: 'river-yoga-2', theme: 'midnight' })
    // The launch guard (LIVE-3126) may dress the Space again in the same look; it never swaps a pick for the default.
    const themes = applyMegaTheme.mock.calls.map((c) => c[1])
    expect(themes[0]).toBe('midnight')
    expect(new Set(themes)).toEqual(new Set(['midnight']))
  })
})

// A NEW SPACE NEEDS CREW AFTER THE BETA (LIVE-2902, R9). The beta end is BETA_CREW_PAYS_UNTIL, the
// one source; the switch is NEW_SPACE_NEEDS_CREW, off by default since the owner's 2026-12-14 ruling (LIVE-3812).
describe('createSpace — a new Space needs Crew after the beta (LIVE-2902)', () => {
  const BEFORE = new Date(BETA_CREW_PAYS_UNTIL.getTime() - 60 * 60 * 1000)
  const AFTER = new Date(BETA_CREW_PAYS_UNTIL.getTime() + 60 * 60 * 1000)
  const BILLED = {
    id: 'owner-0000-4000-a000-000000000own',
    membership_tier: 'crew',
    membership_payment_status: 'active',
    last_stripe_event_at: '2027-01-15T00:00:00Z',
    household_bundle_id: null,
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.stubEnv(NEW_SPACE_NEEDS_CREW_FLAG, 'on')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('before the beta ends, a member without Crew still creates a Space', async () => {
    vi.setSystemTime(BEFORE)
    const out = await run(VALID)
    expect(out.kind).toBe('redirect')
    expect(store.inserts).toHaveLength(1)
  })

  it('after the beta ends, a member without billed Crew is refused with Crew named and /upgrade linked', async () => {
    vi.setSystemTime(AFTER)
    const out = await run(VALID)
    expect(out.kind).toBe('result')
    if (out.kind === 'result') {
      expect(out.result).toMatchObject({ href: '/upgrade' })
      expect('error' in out.result && out.result.error).toContain(ENTITLEMENT_LABEL.crew)
      expect('error' in out.result && out.result.error).not.toMatch(/[$%\d]/)
    }
    expect(store.inserts).toHaveLength(0)
  })

  it('after the beta ends, a comp Crew with no paying status is refused (billed Crew only)', async () => {
    vi.setSystemTime(AFTER)
    store.profile = { ...BILLED, membership_payment_status: null, last_stripe_event_at: null }
    const out = await run(VALID)
    expect(out.kind).toBe('result')
    expect(store.inserts).toHaveLength(0)
  })

  it('after the beta ends, a member who pays for Crew creates a Space', async () => {
    vi.setSystemTime(AFTER)
    store.profile = BILLED
    const out = await run(VALID)
    expect(out.kind).toBe('redirect')
    expect(store.inserts).toHaveLength(1)
  })

  it('after the beta ends, the owner of a paid Space creates one without Crew', async () => {
    vi.setSystemTime(AFTER)
    store.owned = [{ plan: 'business' }]
    const out = await run(VALID)
    expect(out.kind).toBe('redirect')
    expect(store.inserts).toHaveLength(1)
  })

  it('with the switch off, nothing changes after the beta ends', async () => {
    vi.setSystemTime(AFTER)
    vi.stubEnv(NEW_SPACE_NEEDS_CREW_FLAG, '')
    const out = await run(VALID)
    expect(out.kind).toBe('redirect')
    expect(store.inserts).toHaveLength(1)
  })
})
