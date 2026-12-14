import { describe, it, expect, vi, beforeEach } from 'vitest'

// The loader against a fake service-role client: one table name in, its rows out. Filters are not modelled
// (each test seeds exactly the rows that should match); what is under test is the wiring from rows to the
// model, and that a failed read is thrown, logged at the sign-in door, and never swallowed.

type Rows = Record<string, unknown>[]
let tables: Record<string, Rows | Error> = {}
const reads: string[] = []

function query(table: string) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'is', 'order']) q[m] = () => q
  q.range = async (from: number) => {
    reads.push(table)
    const t = tables[table]
    if (t instanceof Error) return { data: null, error: { message: t.message } }
    return { data: from === 0 ? (t ?? []) : [], error: null }
  }
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => query(t) }) }))
const logError = vi.fn()
vi.mock('@/lib/log', () => ({ log: { error: (...a: unknown[]) => logError(...a), warn: vi.fn(), info: vi.fn() } }))

const { getMyOnboarding, loadTeamOnboarding, onboardingSignInLanding } = await import('./progress')

const NOW = new Date('2026-12-20T12:00:00Z')
const lesson = (planId: string, id: string, sort: number) => ({ id, plan_id: planId, parent_id: null, block_type: 'lesson', sort_order: sort, title: `Task ${id}`, required: true, est_minutes: null, practice_id: null })

function seed() {
  tables = {
    member_tags: [{ profile_id: 'emily', context: { group: 'staff', position: '', onboarding: { add: [], remove: [], buddy: 'dan' } } }],
    journey_plans: [
      { id: 'pa', slug: 'team-a-welcome' },
      { id: 'pb', slug: 'team-b-member' },
      { id: 'pc', slug: 'team-c-space' },
    ],
    journey_plan_items: [lesson('pa', 'a1', 0), lesson('pa', 'a2', 1), lesson('pb', 'b1', 0), lesson('pc', 'c1', 0)],
    team_members: [],
    build_access_grants: [],
    profiles: [
      { id: 'emily', community_role: 'member', display_name: 'Emily', handle: 'emily', avatar_url: null },
      { id: 'dan', community_role: 'member', display_name: 'Daniel', handle: 'dan', avatar_url: null },
    ],
    journey_enrollments: ['pa', 'pb', 'pc'].map((plan_id) => ({ profile_id: 'emily', plan_id, started_at: '2026-12-14T12:00:00Z', completed_at: null })),
    journey_lesson_progress: [{ profile_id: 'emily', plan_id: 'pa', item_id: 'a1', completed_at: '2026-12-15T12:00:00Z' }],
  }
}

beforeEach(() => {
  seed()
  reads.length = 0
  logError.mockReset()
})

describe('getMyOnboarding', () => {
  it('reads the caller’s tracks, the next task, days stuck and the buddy', async () => {
    const mine = await getMyOnboarding('emily', NOW)
    if (!mine.onTeam) throw new Error('expected a teammate')
    expect(mine.progress.stage).toBe('core')
    expect(mine.progress.tracks.map((t) => [t.code, t.done, t.total])).toEqual([['A', 1, 2], ['B', 0, 1], ['C', 0, 1]])
    expect(mine.progress.current?.task.href).toBe('/journeys/team-a-welcome/play?lesson=a2')
    expect(mine.progress.daysStuck).toBe(5)
    expect(mine.buddy?.name).toBe('Daniel')
  })

  it('someone with no team tag is not on the Team, and nothing else is read', async () => {
    tables.member_tags = []
    expect(await getMyOnboarding('stranger', NOW)).toEqual({ onTeam: false })
    expect(reads).toEqual(['member_tags'])
  })

  it('the track Journeys not existing yet reads as not loaded, not as an error', async () => {
    tables.journey_plans = []
    const mine = await getMyOnboarding('emily', NOW)
    expect(mine.onTeam && mine.progress.stage).toBe('unloaded')
  })

  it('throws when a read fails, so a failure is never shown as "nothing assigned"', async () => {
    tables.journey_enrollments = new Error('boom')
    await expect(getMyOnboarding('emily', NOW)).rejects.toThrow(/enrollments: boom/)
  })
})

describe('loadTeamOnboarding', () => {
  it('returns every teammate with an account and their progress', async () => {
    const team = await loadTeamOnboarding(NOW)
    expect(team.map((r) => [r.name, r.progress.daysStuck])).toEqual([['Emily', 5]])
  })
})

describe('onboardingSignInLanding', () => {
  const plain = { hasExplicitNext: false, claimLanding: false }

  it('a teammate with a core track open lands on Your onboarding', async () => {
    expect(await onboardingSignInLanding('emily', plain)).toBe('/team/onboarding')
  })

  it('an asked-for destination or a claim wins without reading anything', async () => {
    expect(await onboardingSignInLanding('emily', { ...plain, hasExplicitNext: true })).toBeNull()
    expect(await onboardingSignInLanding('emily', { ...plain, claimLanding: true })).toBeNull()
    expect(reads).toEqual([])
  })

  it('not on the Team, and core done, leave the destination alone', async () => {
    tables.journey_lesson_progress = ['a1', 'a2', 'b1', 'c1'].map((item_id) => ({ profile_id: 'emily', plan_id: `p${item_id[0]}`, item_id, completed_at: '2026-12-15T12:00:00Z' }))
    expect(await onboardingSignInLanding('emily', plain)).toBeNull()
    tables.member_tags = []
    expect(await onboardingSignInLanding('stranger', plain)).toBeNull()
    expect(logError).not.toHaveBeenCalled()
  })

  it('a failed read never throws on the sign-in path, changes nothing, and is logged as an error', async () => {
    tables.member_tags = new Error('db down')
    expect(await onboardingSignInLanding('emily', plain)).toBeNull()
    expect(logError).toHaveBeenCalledWith('team_onboarding.sign_in_landing_failed', expect.objectContaining({ error: expect.stringContaining('db down') }))
  })
})
