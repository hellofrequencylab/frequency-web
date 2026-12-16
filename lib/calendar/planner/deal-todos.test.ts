import { describe, expect, it } from 'vitest'
import { dealGroupLabel, splitDealTodos } from './day-items'

// DEAL FOLLOW-UPS ON A DAY (owner 2026-12-15): a claim drive put thirty deal to-dos on one Saturday and
// the month and week drew thirty lines. Two or more fold into one line; one alone stays itself.

const plans = new Map([
  ['deal-a', { targetKind: 'client' }],
  ['deal-b', { targetKind: 'client' }],
  ['work', { targetKind: 'program' }],
])
const t = (id: string, plan: string | null, done = false) => ({ id, plan, done })

describe('splitDealTodos', () => {
  it('folds two or more deal to-dos and keeps the rest in order', () => {
    const todos = [t('1', 'work'), t('2', 'deal-a'), t('3', null), t('4', 'deal-b', true)]
    const out = splitDealTodos(todos, plans)
    expect(out.todos.map((x) => x.id)).toEqual(['1', '3'])
    expect(out.deals.map((x) => x.id)).toEqual(['2', '4'])
    expect(dealGroupLabel(out.deals)).toBe('2 deal follow-ups, 1 done')
  })

  it('leaves a single deal to-do as a to-do of its own', () => {
    const todos = [t('1', 'work'), t('2', 'deal-a')]
    expect(splitDealTodos(todos, plans)).toEqual({ todos, deals: [] })
  })

  it('counts thirty as one line', () => {
    const todos = Array.from({ length: 30 }, (_, i) => t(String(i), i % 2 ? 'deal-a' : 'deal-b'))
    const out = splitDealTodos(todos, plans)
    expect(out.todos).toEqual([])
    expect(dealGroupLabel(out.deals)).toBe('30 deal follow-ups')
  })
})
