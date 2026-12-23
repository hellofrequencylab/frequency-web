import { describe, it, expect, vi, beforeEach } from 'vitest'

// THE NEXT LESSON IS ONLY OFFERED WHEN THE DOOR WOULD OPEN IT. getMemberJourneyProgress feeds every
// resume link (Academy, both Library views, the right rail, the daily nudge). The lesson door
// (lib/journeys/learn-route.ts) refuses a private draft that is not the viewer's own and a member
// whose access has ended. A resume link to either one lands on a 404 or the sales page, so the
// reader must not hand one out. Progress itself is never dropped: the counts stay.
//
// Mocked: the database client only (an in-memory table fake). The tree, the lock math, the resume
// pick and the door rule are the real code.

const t = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }))

function query(table: string) {
  const eqs: [string, unknown][] = []
  const ins: [string, unknown[]][] = []
  const nulls: string[] = []
  const api = {
    select: () => api,
    order: () => api,
    range: () => api,
    eq: (c: string, v: unknown) => (eqs.push([c, v]), api),
    in: (c: string, v: unknown[]) => (ins.push([c, v]), api),
    is: (c: string) => (nulls.push(c), api),
    then: (resolve: (r: { data: Record<string, unknown>[]; error: null }) => unknown) =>
      resolve({
        data: (t.tables[table] ?? []).filter(
          (r) => eqs.every(([c, v]) => r[c] === v) && ins.every(([c, v]) => v.includes(r[c])) && nulls.every((c) => r[c] == null),
        ),
        error: null,
      }),
  }
  return api
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (table: string) => query(table) }) }))

import { getMemberJourneyProgress } from './progress'
import { libraryDestination, libraryResume } from './library-resume'

const MEMBER = 'local-member'
const plan = (over: Record<string, unknown> = {}) => ({
  id: 'plan-1',
  slug: 'first-light',
  title: 'First Light',
  emoji: null,
  accent: null,
  cover_image: null,
  ongoing: false,
  cover_focus: null,
  drip_interval_days: 7,
  visibility: 'public',
  author_id: 'sample-author',
  category: null,
  ...over,
})

function seed(opts: { plan?: Record<string, unknown>; adoption?: boolean | null; done?: string[]; runId?: string | null } = {}) {
  const p = plan(opts.plan)
  t.tables = {
    journey_enrollments: [
      { profile_id: MEMBER, plan_id: p.id, run_id: opts.runId ?? null, completed_at: null, started_at: '2026-01-01T00:00:00Z', plan: p },
    ],
    journey_plan_items: [
      { plan_id: p.id, id: 'lesson-1', parent_id: null, block_type: 'lesson', sort_order: 0, title: 'Open the door', required: true },
      { plan_id: p.id, id: 'lesson-2', parent_id: null, block_type: 'lesson', sort_order: 1, title: 'Walk through', required: true },
    ],
    journey_lesson_progress: (opts.done ?? []).map((item_id) => ({ profile_id: MEMBER, plan_id: p.id, item_id })),
    journey_plan_adoptions:
      opts.adoption === null ? [] : [{ profile_id: MEMBER, plan_id: p.id, active: opts.adoption ?? true }],
    journey_runs: opts.runId ? [{ id: opts.runId, started_at: '2026-01-01T00:00:00Z', drip_interval_days: 7 }] : [],
  }
}

beforeEach(() => seed())

describe('getMemberJourneyProgress: the next lesson follows the door', () => {
  it('names a practice step after its practice, never just "Practice"', async () => {
    t.tables.journey_plan_items = [
      { plan_id: plan().id, id: 'step-1', parent_id: null, block_type: 'practice', sort_order: 0, title: null, required: true, practice: { title: 'Morning Stillness' } },
    ]
    expect((await getMemberJourneyProgress(MEMBER, { activeOnly: false }))[0].nextLesson?.title).toBe('Morning Stillness')
  })

  it('offers the first lesson not yet done, the same on every device', async () => {
    seed({ done: ['lesson-1'] })
    const phone = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    const laptop = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    expect(phone[0].nextLesson?.id).toBe('lesson-2')
    expect(phone[0].nextLesson?.href).toBe('/journeys/first-light/play?lesson=lesson-2')
    expect(laptop[0].nextLesson).toEqual(phone[0].nextLesson)
    expect(libraryDestination(libraryResume(phone)!)).toEqual({ href: '/journeys/first-light/play?lesson=lesson-2', label: 'Continue' })
  })

  it('offers no lesson of a Journey that went back to draft, and keeps the progress', async () => {
    seed({ plan: { visibility: 'private' }, done: ['lesson-1'] })
    const [j] = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    expect(j.nextLesson).toBeNull()
    expect(j.stepsDone).toBe(1)
    expect(j.percent).toBe(50)
    expect(libraryDestination(j)).toEqual({ href: '/journeys/first-light/learn', label: 'Course home' })
  })

  it('offers no lesson once access has ended while a Run seat remains, and keeps the progress', async () => {
    seed({ adoption: false, runId: 'run-1', done: ['lesson-1'] })
    const [j] = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    expect(j.nextLesson).toBeNull()
    expect(j.stepsDone).toBe(1)
  })

  it('offers no lesson when there is a seat and no access record at all', async () => {
    seed({ adoption: null })
    const [j] = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    expect(j.nextLesson).toBeNull()
  })

  it('offers the lesson again once access is restored, from where the member stopped', async () => {
    seed({ adoption: false, done: ['lesson-1'] })
    expect((await getMemberJourneyProgress(MEMBER, { activeOnly: false }))[0].nextLesson).toBeNull()
    seed({ adoption: true, done: ['lesson-1'] })
    expect((await getMemberJourneyProgress(MEMBER, { activeOnly: false }))[0].nextLesson?.id).toBe('lesson-2')
  })

  it("still offers the author their own draft's next lesson", async () => {
    seed({ plan: { visibility: 'private', author_id: MEMBER }, adoption: null })
    const [j] = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    expect(j.nextLesson?.id).toBe('lesson-1')
  })

  it('leaves a team onboarding track as it was (private, seated without an access record)', async () => {
    seed({ plan: { visibility: 'private', category: 'Team Onboarding' }, adoption: null })
    const [j] = await getMemberJourneyProgress(MEMBER, { activeOnly: false })
    expect(j.nextLesson?.id).toBe('lesson-1')
  })
})
