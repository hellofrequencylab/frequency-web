import { expect, it, vi } from 'vitest'

vi.mock('@/lib/journey-plans', () => ({
  getPlan: async () => ({
    plan: { id: 'plan' },
    items: [{ id: 'a', plan_id: 'plan', block_type: 'practice', practice_id: 'p', title: null, sort_order: 0, practice: { title: 'Morning Stillness' } }],
  }),
  getCompletedLessonIds: async () => new Set<string>(),
}))

import { getJourneyPlayerView } from './store'

it('the course and the player name a practice step after its practice (LIVE-4720)', async () => {
  const view = await getJourneyPlayerView('quiet-mornings', 'me')
  expect(view?.tree.phases[0].modules[0].lessons[0].title).toBe('Morning Stillness')
  expect(view?.lessonsById.a.title).toBe('Morning Stillness')
})
