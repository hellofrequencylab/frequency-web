import { beforeEach, describe, expect, it, vi } from 'vitest'

// The onboarding link's arrival, end to end over an in-memory database (LIVE-3787). The fake speaks just enough
// of the query builder for this store: eq / in / is / neq / or / limit, JSON paths, and the five verbs.
type Row = Record<string, unknown>
const tables: Record<string, Row[]> = {}
const pathGet = (row: Row, col: string): unknown => {
  const parts = col.split(/->>|->/)
  let v: unknown = row
  for (const p of parts) v = v && typeof v === 'object' ? (v as Row)[p] : undefined
  return v === undefined ? null : v
}
function query(table: string) {
  const list = () => (tables[table] ??= [])
  const filters: ((r: Row) => boolean)[] = []
  let verb: 'select' | 'update' | 'delete' = 'select'
  let patch: Row = {}
  let max = Infinity
  const run = () => {
    const hit = list().filter((r) => filters.every((f) => f(r)))
    if (verb === 'update') hit.forEach((r) => Object.assign(r, patch))
    if (verb === 'delete') tables[table] = list().filter((r) => !hit.includes(r))
    return { data: hit.slice(0, max).map((r) => structuredClone(r)), error: null }
  }
  const q = {
    select: () => q,
    update: (p: Row) => ((verb = 'update'), (patch = structuredClone(p)), q),
    delete: () => ((verb = 'delete'), q),
    insert: (r: Row) => {
      if (table === 'journey_enrollments' && list().some((x) => x.plan_id === r.plan_id && x.profile_id === r.profile_id)) return Promise.resolve({ error: { code: '23505', message: 'dup' } })
      list().push({ run_id: null, completed_at: null, ...structuredClone(r) })
      return Promise.resolve({ error: null })
    },
    eq: (c: string, v: unknown) => (filters.push((r) => pathGet(r, c) === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => pathGet(r, c) !== v), q),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(pathGet(r, c))), q),
    is: (c: string, v: null) => (filters.push((r) => pathGet(r, c) === v), q),
    or: (f: string) => {
      const m = /^profile_id\.is\.null,profile_id\.eq\.(.+)$/.exec(f)!
      filters.push((r) => r.profile_id == null || r.profile_id === m[1])
      return q
    },
    limit: (n: number) => ((max = n), q),
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  }
  return q
}

vi.mock('server-only', () => ({}))
vi.mock('@/lib/log', () => ({ log: { warn: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }))
// The Team board and grant, reduced to what they do to the two tables this store reads back.
vi.mock('@/lib/team/team', () => ({
  loadTeamBoard: async () => ({ board: {
    cards: [
      ...(tables.member_tags ?? []).map((t) => ({ id: t.profile_id, pending: false, name: 'Member', group: (t.context as Row).group, position: '', libraryRoles: [] })),
      ...(tables.contacts ?? []).filter((c) => (c.meta as Row).team && !c.profile_id).map((c) => ({ id: `contact:${c.id}`, pending: true, name: 'Pending', group: ((c.meta as Row).team as Row).group, position: '', libraryRoles: [] })),
    ],
  } }),
  grantTeamFromBlock: async (profileId: string, team: Row) => {
    tables.member_tags = (tables.member_tags ?? []).filter((t) => t.profile_id !== profileId)
    tables.member_tags.push({ profile_id: profileId, tag_key: 'team', expires_at: null, context: { group: team.group, position: team.position ?? '', onboarding: team.onboarding } })
    return true
  },
}))

const { mintOnboardingLink, revokeOnboardingLink, redeemOnboardingLink, loadOnboardingRoster, saveOnboardingPicks, enrollAssigned } = await import('./assign-store')

const EMILY_CONTACT = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const PENDING = `contact:${EMILY_CONTACT}`
const EMILY = '11111111-2222-4333-8444-555555555555'
const OTHER = '99999999-2222-4333-8444-555555555555'
const JANITOR = '00000000-2222-4333-8444-555555555555'

const tokenOf = async (id: string) => (await loadOnboardingRoster()).people.find((p) => p.id === id)?.link?.token ?? null
const seatsOf = (profileId: string) => (tables.journey_enrollments ?? []).filter((s) => s.profile_id === profileId).map((s) => s.plan_id).sort()
const tagOf = (profileId: string) => (tables.member_tags ?? []).find((t) => t.profile_id === profileId)

beforeEach(() => {
  process.env.TEAM_ONBOARDING_SECRET = 'test-secret-for-team-onboarding-links'
  for (const k of Object.keys(tables)) delete tables[k]
  tables.spaces = [{ id: 'space-hq', slug: 'hq' }]
  tables.journey_plans = [
    { id: 'plan-a', slug: 'team-a-welcome', space_id: 'space-hq', category: 'Team Onboarding', status: 'approved' },
    { id: 'plan-b', slug: 'team-b-member', space_id: 'space-hq', category: 'Team Onboarding', status: 'approved' },
    // A draft track, a lookalike on another Space and an unrelated Journey never get a seat.
    { id: 'plan-c-draft', slug: 'team-c-space', space_id: 'space-hq', category: 'Team Onboarding', status: 'draft' },
    { id: 'plan-fake', slug: 'team-l4-email', space_id: 'space-other', category: 'Team Onboarding', status: 'approved' },
  ]
  tables.contacts = [{ id: EMILY_CONTACT, space_id: 'space-root', profile_id: null, email: 'pending@example.test', meta: { note: 'kept', team: { group: 'staff', position: '', birth: { birth_data: { date: '1990-01-01' } } } } }]
  tables.member_tags = [{ profile_id: JANITOR, tag_key: 'team', expires_at: null, context: { group: 'staff', position: 'Janitor' } }]
  tables.team_members = []
  tables.profiles = [{ id: JANITOR, community_role: null }, { id: EMILY, community_role: null }, { id: OTHER, community_role: null }]
  tables.journey_enrollments = []
})

describe('a pending teammate arrives through their link', () => {
  it('moves them onto the Team, links the contact, enrolls built tracks only, and works once', async () => {
    expect(await mintOnboardingLink(PENDING, JANITOR)).toBe(true)
    const token = (await tokenOf(PENDING))!
    expect(token).toBeTruthy()

    expect(await redeemOnboardingLink(token, EMILY)).toBe('ok')
    expect(tagOf(EMILY)?.context).toMatchObject({ group: 'staff', onboarding: { link: { usedBy: EMILY } } })
    expect(tables.contacts[0]).toMatchObject({ profile_id: EMILY, meta: { note: 'kept' } })
    expect((tables.contacts[0].meta as Row).team).toBeUndefined()
    expect(seatsOf(EMILY)).toEqual(['plan-a', 'plan-b'])

    // Someone else with the same link gets nothing.
    expect(await redeemOnboardingLink(token, OTHER)).toBe('dead')
    expect(tagOf(OTHER)).toBeUndefined()
    expect(seatsOf(OTHER)).toEqual([])
    // The same person opening it again is let back in, and nothing doubles.
    expect(await redeemOnboardingLink(token, EMILY)).toBe('ok')
    expect(seatsOf(EMILY)).toEqual(['plan-a', 'plan-b'])
  })

  it('carries the picks the Janitor saved before she had an account', async () => {
    expect(await saveOnboardingPicks(PENDING, ['team-l2-programs'], JANITOR, JANITOR)).toBe('saved')
    expect(seatsOf(EMILY)).toEqual([])
    await mintOnboardingLink(PENDING, JANITOR)
    expect(await redeemOnboardingLink((await tokenOf(PENDING))!, EMILY)).toBe('ok')
    expect((tagOf(EMILY)?.context as Row).onboarding).toMatchObject({ add: ['team-l2-programs'], buddy: JANITOR })
  })

  it('does not relink a contact when the account already has one in that Space', async () => {
    tables.contacts.push({ id: 'own', space_id: 'space-root', profile_id: EMILY, email: 'other@example.test', meta: {} })
    await mintOnboardingLink(PENDING, JANITOR)
    expect(await redeemOnboardingLink((await tokenOf(PENDING))!, EMILY)).toBe('ok')
    expect(tables.contacts[0].profile_id).toBeNull()
    expect((tables.contacts[0].meta as Row).team).toBeUndefined()
  })

  it('a revoked, replaced, expired or forged link grants nothing', async () => {
    await mintOnboardingLink(PENDING, JANITOR)
    const first = (await tokenOf(PENDING))!
    await mintOnboardingLink(PENDING, JANITOR)
    const second = (await tokenOf(PENDING))!
    expect(second).not.toBe(first)
    expect(await redeemOnboardingLink(first, EMILY)).toBe('dead')

    expect(await revokeOnboardingLink(PENDING)).toBe(true)
    expect(await tokenOf(PENDING)).toBeNull()
    expect(await redeemOnboardingLink(second, EMILY)).toBe('dead')

    await mintOnboardingLink(PENDING, JANITOR)
    const third = (await tokenOf(PENDING))!
    const team = (tables.contacts[0].meta as Row).team as Row
    ;((team.onboarding as Row).link as Row).exp = '2020-01-01T00:00:00.000Z'
    expect(await redeemOnboardingLink(third, EMILY)).toBe('dead')
    expect(await redeemOnboardingLink('not.a.real.token', EMILY)).toBe('dead')

    expect(tagOf(EMILY)).toBeUndefined()
    expect(seatsOf(EMILY)).toEqual([])
    expect(tables.contacts[0].profile_id).toBeNull()
  })

  it('refuses a contact that already belongs to another account', async () => {
    await mintOnboardingLink(PENDING, JANITOR)
    const token = (await tokenOf(PENDING))!
    tables.contacts[0].profile_id = OTHER
    expect(await redeemOnboardingLink(token, EMILY)).toBe('dead')
    expect(tagOf(EMILY)).toBeUndefined()
  })
})

describe('a teammate with an account', () => {
  beforeEach(() => {
    tables.member_tags.push({ profile_id: EMILY, tag_key: 'team', expires_at: null, context: { group: 'staff', position: 'Steward' } })
  })

  it('is enrolled by their own link, and nobody else can use it', async () => {
    await mintOnboardingLink(EMILY, JANITOR)
    const token = (await tokenOf(EMILY))!
    expect(await redeemOnboardingLink(token, OTHER)).toBe('dead')
    expect(seatsOf(OTHER)).toEqual([])
    expect(await redeemOnboardingLink(token, EMILY)).toBe('ok')
    expect(seatsOf(EMILY)).toEqual(['plan-a', 'plan-b'])
    expect(tagOf(EMILY)?.context).toMatchObject({ group: 'staff', position: 'Steward' })
    expect(await tokenOf(EMILY)).toBeNull()
  })

  it('Save enrolls, unticking a layer later drops only its unfinished seat, and catch-up skips the unassigned', async () => {
    tables.journey_plans.push({ id: 'plan-l2', slug: 'team-l2-programs', space_id: 'space-hq', category: 'Team Onboarding', status: 'approved' })
    expect(await saveOnboardingPicks(EMILY, ['team-l2-programs'], null, JANITOR)).toBe('saved')
    expect(seatsOf(EMILY)).toEqual(['plan-a', 'plan-b', 'plan-l2'])
    expect(await saveOnboardingPicks(EMILY, [], null, JANITOR)).toBe('saved')
    expect(seatsOf(EMILY)).toEqual(['plan-a', 'plan-b'])
    // The Janitor was never assigned, so catch-up leaves him alone.
    expect(await enrollAssigned()).toBe(0)
    expect(seatsOf(JANITOR)).toEqual([])
    expect(await saveOnboardingPicks('contact:00000000-0000-4000-8000-000000000000', [], null, JANITOR)).toBe('missing')
  })
})
