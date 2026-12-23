import { describe, it, expect, vi, beforeEach } from 'vitest'

// THE LESSON CHECK-OFF HOLDS THE SAME DOOR AS THE PAGE. The course home and the player refuse a
// private draft that is not the viewer's own (lib/journeys/learn-route.ts) and anyone whose access
// has ended. The action is a plain POST target, so it must refuse the same people itself: a member
// enrolled in a Journey that went back to draft, or whose access expired, records nothing.
//
// Mocked: sign-in, the plan read, the door's facts and the write. The real rule code runs
// (canEnterJourney, privateTrackOpenTo, the action's own checks).

const m = vi.hoisted(() => ({
  caller: { id: 'member-1' } as { id: string } | null,
  plan: { id: 'plan-1', slug: 'first-light', author_id: 'author-1', visibility: 'public', category: null as string | null },
  items: [{ id: 'lesson-1', block_type: 'lesson' }],
  entry: { viewerProfileId: 'member-1', authorId: 'author-1', canManage: false, enrolled: true, caps: new Set<string>() },
  completeLesson: vi.fn(async () => ({ ok: true })),
  uncompleteLesson: vi.fn(async () => ({ ok: true })),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => m.caller, getCachedViewerProfile: async () => null }))
vi.mock('@/lib/journey-plans', () => ({
  getPlan: async () => ({ plan: m.plan, items: m.items }),
  completeLesson: m.completeLesson,
  uncompleteLesson: m.uncompleteLesson,
}))
vi.mock('@/lib/journeys/entry-door', () => ({ loadJourneyEntryFacts: async () => m.entry }))
vi.mock('@/lib/journeys/runs', () => ({
  getMemberRunForPlan: async () => null,
  getSoloEnrollmentStart: async () => null,
  stampEnrollmentComplete: vi.fn(),
}))
vi.mock('@/lib/journeys/store', () => ({ getJourneyTree: async () => null }))
vi.mock('@/lib/journeys/grants', () => ({ grantJourneyRewards: async () => [], grantExtraCreditIfAny: async () => 0 }))
vi.mock('@/lib/journeys/authoring', () => ({ canEditJourney: async () => false }))
vi.mock('@/lib/team/onboarding/task-gate', () => ({ taskCheckBlock: async () => null }))
vi.mock('@/lib/team/onboarding/project-todos', () => ({ syncTrackTodos: vi.fn() }))
vi.mock('@/lib/courses/credentials', () => ({ issueCertifiedOnFinish: async () => null }))
vi.mock('@/lib/courses/tracks', () => ({ offersCertified: () => false }))

import { completeJourneyLessonAction, uncompleteJourneyLessonAction } from './actions'

beforeEach(() => {
  m.caller = { id: 'member-1' }
  m.plan = { id: 'plan-1', slug: 'first-light', author_id: 'author-1', visibility: 'public', category: null }
  m.entry = { viewerProfileId: 'member-1', authorId: 'author-1', canManage: false, enrolled: true, caps: new Set() }
  m.completeLesson.mockClear()
  m.uncompleteLesson.mockClear()
})

describe('completeJourneyLessonAction door', () => {
  it('records a lesson for an enrolled member of a published Journey', async () => {
    const res = await completeJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(false)
    expect(m.completeLesson).toHaveBeenCalledTimes(1)
    expect(m.completeLesson).toHaveBeenCalledWith('member-1', 'plan-1', 'lesson-1')
  })

  it('refuses an enrolled member once the Journey is a private draft again', async () => {
    m.plan.visibility = 'private'
    const res = await completeJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(true)
    expect(m.completeLesson).not.toHaveBeenCalled()
  })

  it('refuses a member whose access has ended', async () => {
    m.entry.enrolled = false
    const res = await completeJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(true)
    expect(m.completeLesson).not.toHaveBeenCalled()
  })

  it('lets the author walk their own private draft', async () => {
    m.plan.visibility = 'private'
    m.caller = { id: 'author-1' }
    m.entry = { ...m.entry, viewerProfileId: 'author-1', enrolled: false }
    const res = await completeJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(false)
    expect(m.completeLesson).toHaveBeenCalledTimes(1)
  })

  it('keeps a private team onboarding track open to the teammate enrolled in it', async () => {
    m.plan.visibility = 'private'
    m.plan.category = 'Team Onboarding'
    const res = await completeJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(false)
  })

  it('refuses a lesson that belongs to another Journey', async () => {
    const res = await completeJourneyLessonAction('first-light', 'lesson-of-another-journey')
    expect('error' in res).toBe(true)
    expect(m.completeLesson).not.toHaveBeenCalled()
  })

  it('refuses a signed-out caller', async () => {
    m.caller = null
    const res = await completeJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(true)
    expect(m.completeLesson).not.toHaveBeenCalled()
  })
})

// The undo is the same plain POST target. Once access has ended (a refund, a lapsed membership, a
// removed Team seat) the member's completed lessons must stay as they were, so the undo holds the
// same door and only ever touches a lesson of the Journey it was called for.
describe('uncompleteJourneyLessonAction door', () => {
  it('undoes a check-off for an enrolled member', async () => {
    const res = await uncompleteJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(false)
    expect(m.uncompleteLesson).toHaveBeenCalledWith('member-1', 'lesson-1')
  })

  it('leaves progress alone once access has ended', async () => {
    m.entry.enrolled = false
    const res = await uncompleteJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(true)
    expect(m.uncompleteLesson).not.toHaveBeenCalled()
  })

  it('leaves progress alone once the Journey is a private draft again', async () => {
    m.plan.visibility = 'private'
    const res = await uncompleteJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(true)
    expect(m.uncompleteLesson).not.toHaveBeenCalled()
  })

  it('refuses a lesson that belongs to another Journey', async () => {
    const res = await uncompleteJourneyLessonAction('first-light', 'lesson-of-another-journey')
    expect('error' in res).toBe(true)
    expect(m.uncompleteLesson).not.toHaveBeenCalled()
  })

  it('lets the author undo on their own private draft', async () => {
    m.plan.visibility = 'private'
    m.caller = { id: 'author-1' }
    m.entry = { ...m.entry, viewerProfileId: 'author-1', enrolled: false }
    const res = await uncompleteJourneyLessonAction('first-light', 'lesson-1')
    expect('error' in res).toBe(false)
  })
})
