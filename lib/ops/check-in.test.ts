import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Goals area of the weekly agenda (LIVE-3747), against a database that answers nothing: every other
// area is then "not available", which is exactly when a broken goals read must not take the page down.

const goals: { value: unknown; throws: boolean } = { value: null, throws: false }
const team: { value: unknown } = { value: null }

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const down = { data: null, error: { message: 'down' }, count: null }
    const query: unknown = new Proxy(function () {}, {
      get: (_t, key) => (key === 'then' ? (resolve: (v: typeof down) => unknown) => resolve(down) : () => query),
    })
    return { from: () => query }
  },
}))
vi.mock('@/lib/admin/audit', () => ({ logAdminAction: async () => {} }))
vi.mock('@/lib/events/creator-call', () => ({ WALKTHROUGH_OPTIONS: [] }))
vi.mock('@/lib/site-watch/collect', () => ({ readPayments: async () => { throw new Error('down') } }))
vi.mock('@/lib/site-watch/run', () => ({ readSiteWatch: async () => { throw new Error('down') } }))
vi.mock('@/lib/spaces/store', () => ({ loadRootSpaceId: async () => null }))
vi.mock('@/lib/team/team', () => ({
  loadTeamBoard: async () => {
    if (!team.value) throw new Error('down')
    return team.value
  },
}))
vi.mock('./host-health', () => ({ loadHostHealth: async () => { throw new Error('down') } }))
vi.mock('./money', () => ({ loadMoney: async () => { throw new Error('down') } }))
vi.mock('./goals', () => ({
  loadGoalsSummary: async () => {
    if (goals.throws) throw new Error('boom')
    return goals.value
  },
}))

import { loadCheckIn, loadCheckInSummary } from './check-in'

const NOW = new Date('2026-12-14T20:00:00Z')
const goal = (label: string, status: string | null) => ({ key: label, label, current: status === null ? null : 0, target: 1, unit: 'count', percent: 0, status, href: '/admin/goals' })
const summary = (statuses: (string | null)[], available = true) => ({ goals: statuses.map((s, i) => goal(`Goal ${i + 1}`, s)), doneCount: 0, total: 6, available, href: '/admin/goals' })
const goalsSection = async () => (await loadCheckIn(null, NOW)).agenda?.sections.find((s) => s.area === 'goals')

beforeEach(() => {
  goals.value = summary(['not_started', 'not_started', 'in_progress', 'not_started', 'not_started', 'not_started'])
  goals.throws = false
  team.value = null
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the Goals area of the weekly agenda (LIVE-3747)', () => {
  it('is on the agenda and quiet when no goal is behind', async () => {
    expect(await goalsSection()).toMatchObject({ area: 'goals', state: 'quiet', href: '/admin/goals', items: [] })
  })

  it('flags the goals that are behind their pace, by name, with a link to Goals', async () => {
    goals.value = summary(['behind', 'on_pace', 'behind', 'done', 'in_progress', 'not_started'])
    const section = await goalsSection()
    expect(section).toMatchObject({ state: 'flagged', href: '/admin/goals' })
    expect(section?.items[0]).toMatchObject({ sentence: '2 of 6 goals are off track: Goal 1 and Goal 3.', value: '2 of 6', href: '/admin/goals', tone: 'flag' })
    const card = await loadCheckInSummary(NOW)
    expect(card).toMatchObject({ available: true, agendaCount: 1, flaggedCount: 1 })
  })

  it('says not available, and still builds the agenda, when the goals read throws', async () => {
    goals.throws = true
    expect(await goalsSection()).toMatchObject({ area: 'goals', state: 'unavailable', items: [] })
    expect((await loadCheckIn(null, NOW)).agenda?.sections).toHaveLength(9)
    await expect(loadCheckInSummary(NOW)).resolves.toMatchObject({ weekStart: '2026-12-14', href: '/admin/check-in' })
  })

  it('says not available when the goals answer with not one value, never "nothing flagged"', async () => {
    goals.value = summary([null, null, null, null, null, null], false)
    expect((await goalsSection())?.state).toBe('unavailable')
  })

  it('reads the Team board out of what the Team loader hands back, so overdue to-dos reach the agenda', async () => {
    team.value = { board: { cards: [{ id: 'p1', name: 'Ana', pending: false }], totals: { overdueTodos: 2 } }, astro: new Map() }
    const page = await loadCheckIn(null, NOW)
    expect(page.agenda?.sections.find((s) => s.area === 'team')?.items[0]?.sentence).toBe('2 to-dos across the team are overdue.')
    expect(page.people).toEqual([{ id: 'p1', name: 'Ana' }])
  })
})
