import { describe, expect, it } from 'vitest'
import { buildDealColumns, dealIsCurrent, dealTodoLine, projectDeals } from './project-deals'
import type { CrmDeal, CrmStage, SpaceTask } from './pipeline-core'

const stage = (id: string, sort_order: number, kind: CrmStage['kind'] = 'open'): CrmStage => ({ id, name: id.toUpperCase(), sort_order, kind })
const deal = (id: string, over: Partial<CrmDeal> = {}): CrmDeal => ({
  id, title: `Deal ${id}`, contact_name: null, contact_id: null, profile_id: null, stage_id: 'lead', value: 100, currency: 'USD',
  status: 'open', source: null, expected_close_date: null, owner_id: null, created_by: null, created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z', closed_at: null, owner: null, member: null, ...over,
})
const task = (id: string, deal_id: string | null, done = false, due_at: string | null = null): SpaceTask => ({
  id, title: `To-do ${id}`, due_at, completed_at: done ? '2026-11-20T00:00:00Z' : null, deal_id, contact_id: null, created_at: '2026-11-01T00:00:00Z', linkLabel: null,
})
const now = new Date('2026-12-01T12:00:00Z')

describe('projectDeals', () => {
  it('hangs each to-do on its deal, open ones first and soonest due first', () => {
    const [d] = projectDeals([deal('a')], [task('1', 'a', true), task('2', 'a', false, '2026-12-09'), task('3', 'a', false, '2026-12-03'), task('4', null)], (id) => `/d/${id}`)
    expect(d.todos.map((t) => t.id)).toEqual(['3', '2', '1'])
    expect(d.href).toBe('/d/a')
    expect(dealTodoLine(d.todos)).toBe('1 of 3 to-dos done')
  })
})

describe('buildDealColumns', () => {
  const stages = [stage('won', 3, 'won'), stage('lead', 1), stage('talking', 2)]
  it('draws one column per stage in pipeline order, a stageless deal in the first open stage', () => {
    const list = projectDeals([deal('a', { stage_id: 'talking' }), deal('b', { stage_id: null }), deal('c', { stage_id: 'gone' })], [], (id) => id)
    const cols = buildDealColumns(stages, list, now)
    expect(cols.map((c) => c.key)).toEqual(['lead', 'talking', 'won'])
    expect(cols[0].deals.map((d) => d.id)).toEqual(['b', 'c'])
    expect(cols[1].deals.map((d) => d.id)).toEqual(['a'])
  })
  it('keeps a closed deal for 30 days, then lets it leave the board', () => {
    const list = projectDeals(
      [deal('fresh', { stage_id: 'won', status: 'won', closed_at: '2026-11-20T00:00:00Z' }), deal('old', { stage_id: 'won', status: 'won', closed_at: '2026-10-01T00:00:00Z' })],
      [],
      (id) => id,
    )
    expect(buildDealColumns(stages, list, now)[2].deals.map((d) => d.id)).toEqual(['fresh'])
    expect(dealIsCurrent({ status: 'lost', closedAt: null }, now)).toBe(false)
  })
})

describe('dealTodoLine', () => {
  it('says so when there is nothing to do', () => expect(dealTodoLine([])).toBe('No to-dos'))
})
