import { describe, it, expect } from 'vitest'
import { buildJourneyTree, type BlockRow } from './tree'
import { whatsLeft, whatsLeftLine } from './whats-left'

const row = (id: string, parent: string | null, type: string, sort: number, extra: Partial<BlockRow> = {}): BlockRow => ({
  id,
  parent_id: parent,
  block_type: type,
  sort_order: sort,
  title: id,
  required: true,
  est_minutes: null,
  practice_id: null,
  ...extra,
})

// Two weeks: week 1 has three steps (one optional), week 2 has two.
const blocks: BlockRow[] = [
  row('w1', null, 'phase', 0),
  row('a', 'w1', 'reading', 0, { est_minutes: 10 }),
  row('b', 'w1', 'video', 1, { est_minutes: 5 }),
  row('opt', 'w1', 'resource', 2, { required: false, est_minutes: 30 }),
  row('w2', null, 'phase', 1),
  row('c', 'w2', 'exercise', 0),
  row('d', 'w2', 'reflection', 1),
]

describe('whatsLeft, the one count every Journey view shows', () => {
  it('counts required steps left in the week the member is in, with their minutes', () => {
    const w = whatsLeft(buildJourneyTree(blocks, []))
    expect(w.phaseId).toBe('w1')
    expect(w.steps.map((s) => s.id)).toEqual(['a', 'b', 'opt'])
    expect(w.stepsLeft).toBe(2)
    expect(w.minutesLeft).toBe(15)
    expect(w.currentId).toBe('a')
    expect(whatsLeftLine(w, 'week')).toBe('2 steps left this week, about 15 min')
    expect(whatsLeftLine(w, 'week', { short: true })).toBe('2 left')
  })

  it('moves to the next week once the week is done, and never counts an optional step', () => {
    const w = whatsLeft(buildJourneyTree(blocks, ['a', 'b']))
    expect(w.phaseId).toBe('w2')
    expect(w.stepsLeft).toBe(2)
    expect(w.minutesLeft).toBeNull()
    expect(whatsLeftLine(w, 'month')).toBe('2 steps left this month')
  })

  it('stays on the week of the step on screen, and says the week is done', () => {
    const w = whatsLeft(buildJourneyTree(blocks, ['a', 'b']), 'b')
    expect(w.phaseId).toBe('w1')
    expect(w.weekDone).toBe(true)
    expect(w.currentId).toBe('opt')
    expect(whatsLeftLine(w, 'week')).toBe('Week done')
  })

  it('says the Journey is done when every required step is', () => {
    const w = whatsLeft(buildJourneyTree(blocks, ['a', 'b', 'c', 'd']))
    expect(w.journeyDone).toBe(true)
    expect(whatsLeftLine(w, 'week')).toBe('Journey done')
  })

  it('reads the same tree Library and Course read, so both show the same count', () => {
    const tree = buildJourneyTree(blocks, ['a'])
    expect(whatsLeft(tree)).toEqual(whatsLeft(buildJourneyTree([...blocks].reverse(), new Set(['a']))))
  })

  it('is empty for a Journey with no steps', () => {
    expect(whatsLeft(buildJourneyTree([], [])).steps).toEqual([])
  })
})
