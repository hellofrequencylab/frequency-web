// A TEAMMATE SEATED BY ASSIGNMENT, AT THE LESSON DOOR.
//
// The Janitor's Save seats a teammate on a team onboarding track by writing ONE row:
// journey_enrollments (lib/team/onboarding/assign-store.ts applySeats, Path A's file). It writes no
// journey_plan_adoptions row, on purpose ("It never calls adoptPlan"). The lesson door read only
// journey_plan_adoptions, so the seat alone opened nothing:
//
//   · A teammate who ALSO runs the track's Space, or is platform staff, got in through the manage
//     override (journey.editSettings), walking the track as an operator. That is how every
//     teammate who passed, passed.
//   · A teammate who is neither met a 404 on the player and "Journey not found." on the check-off,
//     while the Library (lessonLinkOpen passes a team track through on its seat) and
//     /team/onboarding both linked them there.
//
// The door now reads the seat for a team track, which is what entry-gate.ts already says `enrolled`
// means ("a live journey_enrollments row") and what the Library already assumed. Only for a team
// track: every other Journey still needs its access record, because a refund or a leave ends that
// record and can leave a Run seat behind.
//
// MOCKED: the database (an in-memory table fake) and the capability read. The seed below is what
// applySeats really writes: a seat and nothing else.
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const t = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, caps: [] as string[], fail: '' }))

function query(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const rows = () => (t.tables[table] ?? []).filter((r) => tests.every((f) => f(r)))
  const answer = () => (t.fail === table ? { data: null, error: { message: 'read failed' } } : { data: rows(), error: null })
  const api = {
    select: () => api,
    order: () => api,
    range: () => api,
    limit: () => api,
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), api),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), api),
    maybeSingle: async () => { const a = answer(); return a.error ? a : { data: (a.data as Row[])[0] ?? null, error: null } },
    then: (resolve: (r: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async () => ({ id: 'space-hq', status: 'active' }) }))
vi.mock('@/lib/core/load-capabilities', () => ({ getJourneyCapabilities: async () => new Set<string>(t.caps) }))

import { loadJourneyEntryFacts } from './entry-door'
import { canEnterJourney } from './entry-gate'
import { getMemberJourneyProgress } from './progress'
import { TEAM_TAG } from '@/lib/team/team-core'
import { privateTrackOpenTo } from '@/lib/team/onboarding/lesson-task'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'

const TEAMMATE = 'local-teammate'
const track = { id: 'plan-1', slug: 'welcome', title: 'Welcome', author_id: 'sample-author', visibility: 'private', category: TEAM_ONBOARDING_CATEGORY as string | null, space_id: 'space-hq', space_tier_id: null, drip_interval_days: 0 }
const seat = (over: Row = {}) => ({ profile_id: TEAMMATE, plan_id: 'plan-1', run_id: null, completed_at: null, started_at: '2026-01-01T00:00:00Z', plan: track, ...over })

/** The learn route's two refusals, in its order (lib/journeys/learn-route.ts): a private Journey
 *  opens only through privateTrackOpenTo, then canEnterJourney. */
async function door(plan = track, who = TEAMMATE) {
  const entry = await loadJourneyEntryFacts(who, plan)
  return privateTrackOpenTo(plan, entry) && canEnterJourney(entry)
}

beforeEach(() => {
  t.caps = []
  t.fail = ''
  t.tables = {
    journey_plans: [track],
    journey_enrollments: [seat()],
    journey_plan_adoptions: [],
    journey_plan_items: [{ plan_id: 'plan-1', id: 'lesson-1', parent_id: null, block_type: 'lesson', sort_order: 0, title: 'Meet the Team', required: true }],
    journey_lesson_progress: [],
    journey_runs: [],
    space_memberships: [],
    member_tags: [{ profile_id: TEAMMATE, tag_key: TEAM_TAG, expires_at: null }], // on the Team board, with no seat in the Space
  }
})

describe('what assignment writes (Path A: lib/team/onboarding/assign-store.ts)', () => {
  const source = readFileSync('lib/team/onboarding/assign-store.ts', 'utf8')
  it('a seat row, and never an access record', () => {
    const applySeats = source.slice(source.indexOf('async function applySeats'), source.indexOf('async function writeContext'))
    expect(applySeats).toMatch(/from\('journey_enrollments'\)\.insert\(\{ plan_id: planId, profile_id: profileId \}\)/)
    expect(source).not.toMatch(/from\('journey_plan_adoptions'\)/)
    expect(source).not.toMatch(/adoptPlan\(/)
  })
})

describe('a teammate who does not run the Space, seated by assignment', () => {
  it('opens their track on the seat alone', async () => {
    expect(await door()).toBe(true)
    expect((await loadJourneyEntryFacts(TEAMMATE, track)).canManage).toBe(false)
  })

  it('is sent to a lesson by the Library, and the door they are sent to agrees', async () => {
    const [row] = await getMemberJourneyProgress(TEAMMATE)
    expect(row.nextLesson?.id).toBe('lesson-1')
    expect(await door()).toBe(true)
  })

  it('loses the track when the Janitor takes the seat away (applySeats drop deletes the row)', async () => {
    t.tables.journey_enrollments = []
    expect(await door()).toBe(false)
  })

  it('a teammate with no seat on this track does not get in on someone else\'s', async () => {
    expect(await door(track, 'sample-visitor')).toBe(false)
  })

  it('closes when they are taken off the Team board, and reopens when they are put back', async () => {
    const tags = t.tables.member_tags
    t.tables.member_tags = []
    expect(await door()).toBe(false)
    t.tables.member_tags = tags
    expect(await door()).toBe(true)
  })

  it('a seat that cannot be read opens nothing', async () => {
    t.fail = 'journey_enrollments'
    expect(await door()).toBe(false)
  })
})

describe('the seat opens a team track and nothing else', () => {
  it('a seat with no access record does not open an ordinary Journey (a refund leaves exactly this)', async () => {
    const ordinary = { ...track, category: null, visibility: 'public' }
    t.tables.journey_plans = [ordinary]
    const entry = await loadJourneyEntryFacts(TEAMMATE, ordinary)
    expect(entry.enrolled).toBe(false)
    expect(canEnterJourney(entry)).toBe(false)
  })

  it('a caller that passes no category gets the access record only, as before', async () => {
    expect((await loadJourneyEntryFacts(TEAMMATE, { id: 'plan-1', author_id: 'sample-author' })).enrolled).toBe(false)
  })
})

describe('the other way in, unchanged', () => {
  it('someone who runs the Space (or platform staff) walks the track with no seat at all', async () => {
    t.tables.journey_enrollments = []
    t.caps = ['journey.editSettings']
    expect(await door()).toBe(true)
  })
})
