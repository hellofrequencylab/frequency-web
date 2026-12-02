import { describe, expect, it } from 'vitest'
import { buildBoard } from './planner/board'
import type { PlannerData } from './planner/types'
import { statusBoard } from './project-status-board'

// The Projects board by status (owner 2026-12-01 23:01Z: Active, Deferred, Done, plus automatic Overdue).
const own = { id: 's', role: 'Host' as const, status: 'accepted' as const }
const today = '2026-12-01'
const data: PlannerData = {
  plans: [
    { id: 'retreat', title: 'Spring retreat', stage: 'planning', target: 'Event', team: [], spaces: [own] },
    { id: 'late', title: 'Late launch', stage: 'planning', target: 'Feature', team: [], spaces: [own] },
    { id: 'parked', title: 'Parked idea', stage: 'pencil', target: 'Event', team: [], spaces: [own] },
    { id: 'gone', title: 'Put away', stage: 'cancelled', target: 'Event', team: [], spaces: [own] },
    { id: 'shipped', title: 'Shipped', stage: 'production', target: 'Event', team: [], spaces: [own] },
  ],
  items: [],
  tasks: [],
}
const plans = [
  { id: 'retreat', status: 'active', dueOn: '2026-12-20' },
  { id: 'late', status: 'on_track', dueOn: '2026-11-20' },
  { id: 'parked', status: 'deferred', dueOn: '2026-11-01' },
  { id: 'gone', status: 'active', archivedAt: '2026-11-30T00:00:00Z' },
  { id: 'shipped', status: 'done', dueOn: '2026-11-01' },
]

describe('statusBoard', () => {
  const cols = statusBoard(buildBoard(data, today, 's'), plans, today)
  const ids = (key: string) => cols.find((c) => c.key === key)!.cards.map((c) => c.id)

  it('draws Active, Deferred and Done, in that order', () => {
    expect(cols.map((c) => c.label)).toEqual(['Active', 'Deferred', 'Done'])
  })

  it('puts each project in its status column; a put-away one reads Deferred', () => {
    expect(ids('active')).toEqual(['late', 'retreat'])
    expect(ids('deferred').sort()).toEqual(['gone', 'parked'])
    expect(ids('done')).toEqual(['shipped'])
  })

  it('flags Overdue only on an Active project past its due day, and leads the column with it', () => {
    const active = cols.find((c) => c.key === 'active')!.cards
    expect(active[0]).toMatchObject({ id: 'late', overdue: true, health: { label: 'Overdue' } })
    expect(active[1].overdue).toBe(false)
    expect(cols.flatMap((c) => c.cards).filter((c) => c.overdue).map((c) => c.id)).toEqual(['late'])
  })
  it("follows the owner's pick over a called-off stage: Active stays Active, a loose deal follows its stage", () => {
    const calledOff = { ...data, plans: data.plans.map((p) => (p.id === 'retreat' ? { ...p, stage: 'cancelled' as const } : p)) }
    const board = statusBoard(buildBoard(calledOff, today, 's'), plans, today)
    expect(board.find((c) => c.key === 'active')!.cards.map((c) => c.id)).toContain('retreat')
    const loose = statusBoard([{ key: 'cancelled', label: 'Deferred', hint: '', cards: [{ id: 'deal-x', stage: 'cancelled' }] }] as never, [], today)
    expect(loose.find((c) => c.key === 'deferred')!.cards.map((c) => c.id)).toEqual(['deal-x'])
  })
})
