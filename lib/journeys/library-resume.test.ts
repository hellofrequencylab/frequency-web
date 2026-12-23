import { describe, expect, it } from 'vitest'
import type { MemberJourneyProgress } from './progress'
import { libraryResume, libraryDestination } from './library-resume'

const next = { id: 'focus', href: '/journeys/creator/play?lesson=focus', title: 'Focus' }
const learner = (data: Partial<MemberJourneyProgress> = {}) =>
  ({ slug: 'creator', percent: 20, complete: false, ongoing: false, nextLesson: next, ...data }) as MemberJourneyProgress

describe('Academy and Library resume', () => {
  it('opens the most recent released lesson, skipping waiting cohorts and completed plans', () => {
    const ready = learner({ inCohort: true })
    const selected = libraryResume([learner({ opensAt: '2027-01-01' }), learner({ complete: true }), ready, learner()])
    expect(selected).toBe(ready)
    expect(libraryDestination(selected!)).toEqual({ href: next.href, label: 'Continue' })
  })
  it('never opens a waiting or missing lesson directly', () => {
    const waiting = learner({ opensAt: '2027-01-01' })
    expect(libraryResume([waiting])).toBe(waiting)
    for (const j of [waiting, learner({ nextLesson: null })]) {
      expect(libraryDestination(j)).toEqual({ href: '/journeys/creator/learn', label: 'Course home' })
    }
  })
  it('continues a long Journey when completed steps still round to zero percent', () => {
    const ongoing = learner({ percent: 0, stepsDone: 1, stepsTotal: 365 })
    expect(libraryDestination(ongoing)).toEqual({ href: next.href, label: 'Continue' })
  })
  it('keeps annual Journeys in the library without restarting finished courses', () => {
    const done = learner({ complete: true })
    const annual = learner({ complete: true, ongoing: true, nextLesson: null })
    expect(libraryResume([])).toBeNull()
    expect(libraryResume([done])).toBeNull()
    expect(libraryDestination(done).label).toBe('Revisit')
    expect(libraryResume([done, annual])).toBe(annual)
    expect(libraryDestination(learner({ percent: 0 })).label).toBe('Start')
  })
})
