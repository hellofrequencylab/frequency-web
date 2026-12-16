import { describe, expect, it } from 'vitest'
import { trackOfTodo, trackTodoPatch, trackTodoTitle } from './project-todos-core'
import type { TrackProgress } from './progress-core'

const track = (slug: TrackProgress['slug'], done: number, total: number, state: TrackProgress['state'] = 'open'): TrackProgress => ({
  slug, code: 'A', title: 't', level: 1, state, reason: null, done, total, percent: 0, current: null,
})
const labels = ['Onboarding', 'team-a-welcome']

describe('track to-dos', () => {
  it('reads the track from the labels, and only with the Onboarding label', () => {
    expect(trackOfTodo(labels)).toBe('team-a-welcome')
    expect(trackOfTodo(['team-a-welcome'])).toBeNull()
    expect(trackOfTodo(['onboarding', 'nope'])).toBeNull()
  })

  it('titles a track with its progress', () => {
    expect(trackTodoTitle('team-a-welcome', { done: 3, total: 10 })).toBe('Team onboarding: Track A, Welcome and how we work (3 of 10)')
    expect(trackTodoTitle('team-l9-janitor', null)).toBe('Team onboarding: Track L9, Janitor and governance')
  })

  it('updates the count and ticks the to-do when the track is done', () => {
    expect(trackTodoPatch({ title: 'x', status: 'open', labels }, [track('team-a-welcome', 3, 10)])).toEqual({ title: 'Team onboarding: Track A, Welcome and how we work (3 of 10)' })
    expect(trackTodoPatch({ title: 'x', status: 'open', labels }, [track('team-a-welcome', 10, 10, 'done')])).toEqual({ title: 'Team onboarding: Track A, Welcome and how we work (10 of 10)', status: 'done' })
  })

  it('never reopens a ticked to-do, and leaves other to-dos alone', () => {
    const done = { title: 'Team onboarding: Track A, Welcome and how we work (2 of 10)', status: 'done', labels }
    expect(trackTodoPatch(done, [track('team-a-welcome', 2, 10)])).toBeNull()
    expect(trackTodoPatch({ ...done, title: 'old' }, [track('team-a-welcome', 2, 10)])).toEqual({ title: 'Team onboarding: Track A, Welcome and how we work (2 of 10)' })
    expect(trackTodoPatch({ title: 'Call Emily', status: 'open', labels: [] }, [track('team-a-welcome', 2, 10)])).toBeNull()
    expect(trackTodoPatch({ title: 'x', status: 'open', labels }, [])).toBeNull()
  })
})
