import { beforeEach, describe, expect, it, vi } from 'vitest'

const io = vi.hoisted(() => ({ seats: vi.fn(), tasks: vi.fn(), titles: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/spaces/operated', () => ({ listSeatedSpaces: io.seats }))
vi.mock('@/lib/crm/tasks', () => ({ listOpenTasksAssignedTo: io.tasks }))
vi.mock('@/lib/calendar/plans-store', () => ({ readablePlanTitles: io.titles }))

import { loadMyWork } from './my-work'

const task = (over: Record<string, unknown>) => ({ title: 'T', status: 'open', dueAt: null, assigneeProfileId: 'me', planId: null, priority: null, ...over })

beforeEach(() => {
  io.seats.mockResolvedValue([
    { id: 's1', slug: 'one', name: 'One', timeZone: null, team: true },
    { id: 's2', slug: 'two', name: 'Two', timeZone: null, team: false },
  ])
  io.titles.mockResolvedValue(new Map([['p-open', 'Retreat']]))
})

describe('my work across Spaces, the lock', () => {
  it('drops a to-do on a project the session cannot read, a loose to-do on a Collaborator seat, and any other Space', async () => {
    io.tasks.mockResolvedValue([
      task({ id: 'a', spaceId: 's1', planId: 'p-open', dueAt: '2026-12-20T12:00:00.000Z' }),
      task({ id: 'b', spaceId: 's1', planId: 'p-private' }),
      task({ id: 'c', spaceId: 's1' }),
      task({ id: 'd', spaceId: 's2' }),
      task({ id: 'e', spaceId: 's2', planId: 'p-open' }),
      task({ id: 'f', spaceId: 's9', planId: 'p-open' }),
    ])
    const items = await loadMyWork('me')
    expect(items.map((i) => [i.id, i.spaceSlug, i.planTitle, i.dueDay])).toEqual([
      ['a', 'one', 'Retreat', '2026-12-20'],
      ['c', 'one', null, null],
      ['e', 'two', 'Retreat', null],
    ])
    expect(io.tasks).toHaveBeenCalledWith('me', ['s1', 's2'])
    expect(io.titles).toHaveBeenCalledWith(['p-open', 'p-private', 'p-open', 'p-open'])
  })

  it('reads nothing for nobody, or for someone with no seat', async () => {
    expect(await loadMyWork(null)).toEqual([])
    io.seats.mockResolvedValue([])
    expect(await loadMyWork('me')).toEqual([])
    expect(io.tasks).not.toHaveBeenCalled()
  })
})
