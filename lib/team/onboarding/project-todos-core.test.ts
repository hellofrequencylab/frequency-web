import { describe, expect, it } from 'vitest'
import { trackOfTodo, trackTodoPatch, trackTodoTitle } from './project-todos-core'
import type { TrackProgress } from './progress-core'

const track = (slug: TrackProgress['slug'], done: number, total: number, state: TrackProgress['state'] = 'open'): TrackProgress => ({
  slug, code: 'A', title: 't', level: 1, state, reason: null, done, total, percent: 0, current: null,
})
const labels = ['Onboarding', 'team-start']

describe('track to-dos', () => {
  it('reads the track from the labels, and only with the Onboarding label', () => {
    expect(trackOfTodo(labels)).toBe('team-start')
    expect(trackOfTodo(['team-start'])).toBeNull()
    expect(trackOfTodo(['onboarding', 'nope'])).toBeNull()
  })

  it('titles a track with its progress', () => {
    expect(trackTodoTitle('team-start', { done: 3, total: 10 })).toBe('Team onboarding: Track 1, Start here (3 of 10)')
    expect(trackTodoTitle('team-platform', null)).toBe('Team onboarding: Track 6, Platform and governance')
  })

  it('updates the count and ticks the to-do when the track is done', () => {
    expect(trackTodoPatch({ title: 'x', status: 'open', labels }, [track('team-start', 3, 10)])).toEqual({ title: 'Team onboarding: Track 1, Start here (3 of 10)' })
    expect(trackTodoPatch({ title: 'x', status: 'open', labels }, [track('team-start', 10, 10, 'done')])).toEqual({ title: 'Team onboarding: Track 1, Start here (10 of 10)', status: 'done' })
  })

  it('never reopens a ticked to-do, and leaves other to-dos alone', () => {
    const done = { title: 'Team onboarding: Track 1, Start here (2 of 10)', status: 'done', labels }
    expect(trackTodoPatch(done, [track('team-start', 2, 10)])).toBeNull()
    expect(trackTodoPatch({ ...done, title: 'old' }, [track('team-start', 2, 10)])).toEqual({ title: 'Team onboarding: Track 1, Start here (2 of 10)' })
    expect(trackTodoPatch({ title: 'Call Emily', status: 'open', labels: [] }, [track('team-start', 2, 10)])).toBeNull()
    expect(trackTodoPatch({ title: 'x', status: 'open', labels }, [])).toBeNull()
  })
})
