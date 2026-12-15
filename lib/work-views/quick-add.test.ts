import { describe, expect, it } from 'vitest'
import { quickAddDayLabel, readQuickAdd } from './quick-add'

const people = [
  { id: 'p1', name: 'Emily Ross', handle: 'em' },
  { id: 'p2', name: 'Daniel Tyack' },
  { id: 'p3', name: 'Emily Stone' },
]
const TUE = '2026-12-15'

describe('readQuickAdd', () => {
  it('reads the brief example: a person and a day, and leaves the title', () => {
    const r = readQuickAdd('Call venue @daniel fri', people, TUE)
    expect(r).toMatchObject({ title: 'Call venue', dueDay: '2026-12-18', priority: null, unknownPeople: [] })
    expect(r.assignee?.id).toBe('p2')
    expect(quickAddDayLabel(r.dueDay as string)).toBe('Fri, Dec 18')
  })

  it('keeps an @word that fits two people or nobody in the title and says so', () => {
    const r = readQuickAdd('Ring @emily and @zed', people, TUE)
    expect(r.assignee).toBeNull()
    expect(r.title).toBe('Ring @emily and @zed')
    expect(r.unknownPeople).toEqual(['@emily', '@zed'])
  })

  it('matches a handle and a full name with no space', () => {
    expect(readQuickAdd('x @em', people, TUE).assignee?.id).toBe('p1')
    expect(readQuickAdd('x @EmilyStone', people, TUE).assignee?.id).toBe('p3')
  })

  it('reads today, tomorrow, a weekday as the next one coming, and dates', () => {
    expect(readQuickAdd('a today', people, TUE).dueDay).toBe('2026-12-15')
    expect(readQuickAdd('a tomorrow', people, TUE).dueDay).toBe('2026-12-16')
    expect(readQuickAdd('a tue', people, TUE).dueDay).toBe('2026-12-22')
    expect(readQuickAdd('a monday', people, TUE).dueDay).toBe('2026-12-21')
    expect(readQuickAdd('a dec 18', people, TUE).dueDay).toBe('2026-12-18')
    expect(readQuickAdd('a jan 3rd', people, TUE).dueDay).toBe('2027-01-03')
    expect(readQuickAdd('a 12/31', people, TUE).dueDay).toBe('2026-12-31')
  })

  it('takes only the first day and the first person, and leaves later ones as words', () => {
    const r = readQuickAdd('Plan fri dinner sat @daniel @em', people, TUE)
    expect(r.dueDay).toBe('2026-12-18')
    expect(r.assignee?.id).toBe('p2')
    expect(r.title).toBe('Plan dinner sat @em')
    expect(r.unknownPeople).toEqual([])
  })

  it('reads a priority word and leaves a month with no day alone', () => {
    const r = readQuickAdd('Fix the may report !high', people, TUE)
    expect(r).toMatchObject({ title: 'Fix the may report', priority: 'high', dueDay: null })
  })

  it('removing a word undoes what it set', () => {
    expect(readQuickAdd('Call venue @daniel', people, TUE).dueDay).toBeNull()
    expect(readQuickAdd('Call venue fri', people, TUE).assignee).toBeNull()
  })
})
