// A BENEFIT IS RE-CHECKED ON EVERY VISIT. A Journey that one membership opens stays open only while
// that membership is current, and a team onboarding track only while the Team seat is. The answer is
// asked again at each protected read (the Course, the player, the check-off, the Journey page and the
// Library's resume links) and never stored. Progress is never touched by a refusal.
//
// MOCKED: the database (an in-memory table fake), the Space read and the capability read. Both
// decisions run their REAL rule here: the membership one through spaceBenefitFor (the profile-id form
// of mySpaceBenefit), the Team one through teamAccessFor (the profile-id form of
// getCurrentTeamAccess) and the Team board's own tag read.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const t = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, fail: '' as string, reads: [] as string[], writes: [] as string[], space: { id: 'space-1', status: 'active' } as { id: string; status: string; ownerProfileId?: string } | null }))

function query(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  const rows = () => (t.tables[table] ?? []).filter((r) => tests.every((f) => f(r)))
  const answer = () => {
    t.reads.push(table)
    return t.fail === table ? { data: null, error: { message: 'read failed' } } : { data: rows(), error: null }
  }
  const api = {
    select: () => api,
    order: () => api,
    range: () => api,
    limit: () => api,
    insert: () => (t.writes.push(table), api),
    update: () => (t.writes.push(table), api),
    delete: () => (t.writes.push(table), api),
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), api),
    in: (c: string, v: unknown[]) => (tests.push((r) => v.includes(r[c])), api),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), api),
    maybeSingle: async () => { const a = answer(); return a.error ? a : { data: (a.data as Row[])[0] ?? null, error: null } },
    then: (resolve: (r: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => (t.space && t.space.id === id ? t.space : null) }))
vi.mock('@/lib/core/load-capabilities', () => ({ getJourneyCapabilities: async () => new Set<string>() }))

import * as boundaries from './access-boundaries'
import { closedJourneyIds, journeyMembershipDecision } from './access-boundaries'
import { loadJourneyEntryFacts } from './entry-door'
import { canEnterJourney } from './entry-gate'
import { getMemberJourneyProgress } from './progress'
import { getJourneyView } from '@/lib/journey-plans'
import { privateTrackOpenTo } from '@/lib/team/onboarding/lesson-task'
import { TEAM_ONBOARDING_CATEGORY } from '@/lib/team/onboarding/contract'

const MEMBER = 'local-member'
const OTHER = 'sample-visitor'
const rule = { spaceId: 'space-1', tierId: 'tier-gold', profileId: MEMBER }
const planRow = (over: Row = {}): Row => ({
  id: 'plan-1', slug: 'first-light', title: 'First Light', author_id: 'sample-author', visibility: 'public', category: null,
  space_id: 'space-1', space_tier_id: 'tier-gold', drip_interval_days: 7, ...over,
})
const teamTag = (over: Row = {}): Row => ({ profile_id: MEMBER, tag_key: 'team', expires_at: null, ...over })
const seat = (over: Row = {}): Row => ({ id: 'seat-1', space_id: 'space-1', profile_id: MEMBER, role: 'editor', status: 'active', invited_by: null, created_at: '2026-01-01T00:00:00Z', ...over })
const membership = (over: Row = {}): Row => ({ space_id: 'space-1', member_profile_id: MEMBER, tier_id: 'tier-gold', status: 'active', ...over })

function seed(opts: { plan?: Row; memberships?: Row[]; orderId?: string | null; done?: string[] } = {}) {
  const p = planRow(opts.plan)
  t.fail = ''
  t.reads = []
  t.writes = []
  t.space = { id: 'space-1', status: 'active' }
  t.tables = {
    journey_plans: [p],
    space_memberships: opts.memberships ?? [membership()],
    journey_plan_adoptions: [{ profile_id: MEMBER, plan_id: p.id, active: true, order_id: opts.orderId ?? null }],
    journey_enrollments: [{ profile_id: MEMBER, plan_id: p.id, run_id: null, completed_at: null, started_at: '2026-01-01T00:00:00Z', plan: p }],
    journey_plan_items: [
      { plan_id: p.id, id: 'lesson-1', parent_id: null, block_type: 'lesson', sort_order: 0, title: 'Open the door', required: true },
      { plan_id: p.id, id: 'lesson-2', parent_id: null, block_type: 'lesson', sort_order: 1, title: 'Walk through', required: true },
    ],
    journey_lesson_progress: (opts.done ?? ['lesson-1']).map((item_id) => ({ profile_id: MEMBER, plan_id: p.id, item_id })),
    journey_runs: [],
    // The Team: nobody holds a seat in the Space, and the member is on the Team board.
    space_members: [],
    member_tags: [teamTag()],
  }
}
const door = async (profile = MEMBER) => canEnterJourney(await loadJourneyEntryFacts(profile, { id: 'plan-1', author_id: 'sample-author' }))
const setMembership = (over: Row | null) => { t.tables.space_memberships = over ? [membership(over)] : [] }

beforeEach(() => { seed(); vi.restoreAllMocks() })

describe('the membership decision (stand-in for mySpaceBenefit)', () => {
  it('allows a current member of the named membership, with no stored end date', async () => {
    expect(await journeyMembershipDecision(rule)).toEqual({ allowed: true, expiresAt: null })
  })
  it.each([
    ['cancelled', () => setMembership({ status: 'cancelled' })],
    ['expired and removed', () => setMembership(null)],
    ['on the waitlist', () => setMembership({ status: 'waitlist' })],
    ['a different membership', () => setMembership({ tier_id: 'tier-silver' })],
    ["another member's", () => setMembership({ member_profile_id: OTHER })],
    ["another Space's", () => setMembership({ space_id: 'space-2' })],
    ['in a suspended Space', () => { t.space = { id: 'space-1', status: 'suspended' } }],
    ['in a Space that is gone', () => { t.space = null }],
    ['unreadable', () => { t.fail = 'space_memberships' }],
  ])('refuses a membership that is %s', async (_name, change) => {
    change()
    expect(await journeyMembershipDecision(rule)).toEqual({ allowed: false, expiresAt: null })
  })
})

describe('the lesson door asks again on every visit', () => {
  it('opens for an enrolled member whose membership is current', async () => {
    expect(await door()).toBe(true)
  })
  it('closes on the next visit after the membership is cancelled, and opens again when it is back', async () => {
    expect(await door()).toBe(true)
    setMembership({ status: 'cancelled' })
    expect(await door()).toBe(false)
    expect(await door()).toBe(false)
    setMembership({})
    expect(await door()).toBe(true)
  })
  it('closes when the Space is suspended and when the membership row is gone', async () => {
    t.space = { id: 'space-1', status: 'suspended' }
    expect(await door()).toBe(false)
    t.space = { id: 'space-1', status: 'active' }
    setMembership(null)
    expect(await door()).toBe(false)
  })
  it('refuses rather than opens when the Journey or the membership cannot be read', async () => {
    t.fail = 'journey_plans'
    expect(await door()).toBe(false)
    t.fail = 'space_memberships'
    expect(await door()).toBe(false)
  })
  it("another member's current membership opens nothing for this one", async () => {
    t.tables.space_memberships = [membership({ member_profile_id: OTHER })]
    expect(await door()).toBe(false)
    expect(await door(OTHER)).toBe(false) // a membership with no enrolment is not a seat
  })
  it('a Journey bought with an order stays open: the order is its access, and a refund ends it', async () => {
    seed({ orderId: 'order-1', memberships: [] })
    expect(await door()).toBe(true)
  })
  it('a Journey with no membership on it never reads memberships', async () => {
    seed({ plan: { space_tier_id: null }, memberships: [] })
    expect(await door()).toBe(true)
    expect(t.reads).not.toContain('space_memberships')
  })
  it('never writes: the access record and the progress are as they were', async () => {
    setMembership({ status: 'cancelled' })
    await door()
    expect(t.writes).toEqual([])
    expect(t.tables.journey_plan_adoptions[0].active).toBe(true)
    expect(t.tables.journey_lesson_progress).toHaveLength(1)
  })
})

describe('the Journey page and the Library follow the same answer', () => {
  it('the Journey page stops treating a lapsed member as inside, so it shows the way back in', async () => {
    expect((await getJourneyView(MEMBER, 'first-light'))?.adopted).toBe(true)
    setMembership({ status: 'cancelled' })
    expect((await getJourneyView(MEMBER, 'first-light'))?.adopted).toBe(false)
  })
  it('the Library keeps the Journey and its progress but offers no lesson link while the membership is lapsed', async () => {
    const [before] = await getMemberJourneyProgress(MEMBER)
    expect(before.nextLesson?.id).toBe('lesson-2')
    setMembership({ status: 'cancelled' })
    const [lapsed] = await getMemberJourneyProgress(MEMBER)
    expect(lapsed.nextLesson).toBeNull()
    expect(lapsed.percent).toBe(before.percent)
    setMembership({})
    expect((await getMemberJourneyProgress(MEMBER))[0].nextLesson?.id).toBe('lesson-2')
  })
})

describe('a team onboarding track and a removed Team seat', () => {
  const track = { space_tier_id: null, category: TEAM_ONBOARDING_CATEGORY, visibility: 'private' }
  const trackDoor = async () => {
    const entry = await loadJourneyEntryFacts(MEMBER, { id: 'plan-1', author_id: 'sample-author' })
    return privateTrackOpenTo({ category: TEAM_ONBOARDING_CATEGORY }, entry) && canEnterJourney(entry)
  }
  const decide = () => boundaries.teamTrackSeatDecision({ spaceId: 'space-1', profileId: MEMBER })
  const offTheBoard = () => { t.tables.member_tags = [] }

  it('a teammate on the Team board keeps their track, with or without a seat in the Space', async () => {
    seed({ plan: track })
    expect(await decide()).toEqual({ allowed: true })
    expect(await trackDoor()).toBe(true)
    expect([...(await closedJourneyIds(MEMBER, ['plan-1']))]).toEqual([])
  })
  it('a direct seat in the Space keeps it open on its own: an active seat, or the owner', async () => {
    seed({ plan: track })
    offTheBoard()
    t.tables.space_members = [seat()]
    expect(await decide()).toEqual({ allowed: true })
    expect(await trackDoor()).toBe(true)
    t.tables.space_members = []
    t.space = { id: 'space-1', status: 'active', ownerProfileId: MEMBER }
    expect(await decide()).toEqual({ allowed: true })
  })
  it('REAL removal: off the Team board and with no seat, the track, its check-off door and its Library link close', async () => {
    seed({ plan: track })
    offTheBoard()
    expect(await decide()).toEqual({ allowed: false })
    expect(await trackDoor()).toBe(false)
    expect([...(await closedJourneyIds(MEMBER, ['plan-1']))]).toEqual(['plan-1'])
    expect((await getMemberJourneyProgress(MEMBER))[0].nextLesson).toBeNull()
    // Asking again changes nothing and writes nothing.
    for (let i = 0; i < 3; i++) expect(await decide()).toEqual({ allowed: false })
    // Progress survives the removal and is there when they are put back.
    expect(t.writes).toEqual([])
    expect(t.tables.journey_lesson_progress).toHaveLength(1)
    t.tables.member_tags = [teamTag()]
    expect(await trackDoor()).toBe(true)
    expect((await getMemberJourneyProgress(MEMBER))[0].nextLesson?.id).toBe('lesson-2')
  })
  it('a seat that is suspended, invited or in another Space is not a seat', async () => {
    seed({ plan: track })
    offTheBoard()
    for (const row of [seat({ status: 'suspended' }), seat({ status: 'invited' }), seat({ space_id: 'space-2' }), seat({ profile_id: OTHER }), seat({ role: 'not-a-role' })]) {
      t.tables.space_members = [row]
      expect(await decide(), JSON.stringify(row)).toEqual({ allowed: false })
    }
    expect(await trackDoor()).toBe(false)
  })
  it('a team tag that has ended, is someone else\'s, or is a different tag is not a place on the Team', async () => {
    seed({ plan: track })
    for (const row of [teamTag({ expires_at: '2026-06-01T00:00:00Z' }), teamTag({ profile_id: OTHER }), teamTag({ tag_key: 'crew' })]) {
      t.tables.member_tags = [row]
      expect(await decide(), JSON.stringify(row)).toEqual({ allowed: false })
    }
  })
  it('a suspended, archived or missing Space closes the track for everyone, seat and tag or not', async () => {
    seed({ plan: track })
    t.tables.space_members = [seat()]
    for (const space of [{ id: 'space-1', status: 'suspended' }, { id: 'space-1', status: 'archived' }, null]) {
      t.space = space
      expect(await decide()).toEqual({ allowed: false })
    }
    expect(await trackDoor()).toBe(false)
  })
  it('refuses when the Team cannot be read, and refuses an empty question', async () => {
    seed({ plan: track })
    t.fail = 'member_tags'
    expect(await decide()).toEqual({ allowed: false })
    t.fail = ''
    expect(await boundaries.teamTrackSeatDecision({ spaceId: '', profileId: MEMBER })).toEqual({ allowed: false })
    expect(await boundaries.teamTrackSeatDecision({ spaceId: 'space-1', profileId: '' })).toEqual({ allowed: false })
    expect(await boundaries.teamTrackSeatDecision({ spaceId: 'space-2', profileId: MEMBER })).toEqual({ allowed: false })
  })
  it('asks once per Space for many tracks, with the profile it was handed', async () => {
    seed({ plan: track })
    t.tables.journey_plans.push(planRow({ ...track, id: 'plan-2', slug: 'second-track' }))
    const asked: unknown[] = []
    boundaries.teamSeat.decide = async (q) => { asked.push(q); return { allowed: false } }
    try {
      expect([...(await closedJourneyIds(MEMBER, ['plan-1', 'plan-2']))].sort()).toEqual(['plan-1', 'plan-2'])
      expect(asked).toEqual([{ spaceId: 'space-1', profileId: MEMBER }])
    } finally {
      boundaries.teamSeat.decide = boundaries.teamTrackSeatDecision
    }
  })
  it('a Journey that is not a team track never asks about a Team seat', async () => {
    const asked: unknown[] = []
    boundaries.teamSeat.decide = async (q) => { asked.push(q); return { allowed: false } }
    try {
      expect(await door()).toBe(true)
      expect(asked).toEqual([])
    } finally {
      boundaries.teamSeat.decide = boundaries.teamTrackSeatDecision
    }
  })
})
