import { describe, expect, it } from 'vitest'
import { addDays } from './planner/days'
import {
  calendarProjectSpans,
  derivedProjectRun,
  derivedSpan,
  foldProjectLanes,
  laneCount,
  projectBarLabel,
  projectBarsIn,
  projectBarsInWeekRow,
  projectSpan,
} from './project-bars'

// PROJECTS ON THE CALENDAR AND THE TIMELINE (SCAN-1414): which days a project's bar covers inside what is
// on screen, how bars stack, and how the Timeline orders and pins its rows.

const TODAY = '2026-12-01'
const p = (id: string, startOn: string | null, dueOn: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  startOn,
  dueOn,
  status: 'active',
  ...extra,
})

describe('projectSpan', () => {
  it('runs from the start day to the due day', () => {
    expect(projectSpan(p('a', '2026-12-02', '2026-12-09'), TODAY)).toMatchObject({ from: '2026-12-02', to: '2026-12-09', overdue: false, done: false })
  })

  it('sits on the due day alone with no start, or with a start after the due day', () => {
    expect(projectSpan(p('a', null, '2026-12-09'), TODAY)).toMatchObject({ from: '2026-12-09', to: '2026-12-09' })
    expect(projectSpan(p('a', '2026-12-20', '2026-12-09'), TODAY)).toMatchObject({ from: '2026-12-09', to: '2026-12-09' })
  })

  it('needs a due day on the calendar, while the Timeline also takes a start day alone', () => {
    expect(projectSpan(p('a', '2026-12-02', null), TODAY, { needDue: true })).toBeNull()
    expect(projectSpan(p('a', '2026-12-02', null), TODAY)).toMatchObject({ from: '2026-12-02', to: '2026-12-02' })
    expect(projectSpan(p('a', null, null), TODAY)).toBeNull()
  })

  it('flags Overdue when the due day passed and it is not Done', () => {
    expect(projectSpan(p('a', null, '2026-11-30'), TODAY)?.overdue).toBe(true)
    expect(projectSpan(p('a', null, '2026-12-01'), TODAY)?.overdue).toBe(false)
    expect(projectSpan(p('a', null, '2026-11-30', { status: 'done' }), TODAY)).toMatchObject({ overdue: false, done: true })
  })
})

describe('projectBarLabel', () => {
  it('names the project, its due day and Overdue', () => {
    expect(projectBarLabel(projectSpan(p('Spring retreat', null, '2026-11-25'), TODAY)!)).toBe('Spring retreat, due Wed, Nov 25, Overdue')
  })
  it('names the status when it is not overdue', () => {
    expect(projectBarLabel(projectSpan(p('Launch', '2026-12-02', '2026-12-04', { status: 'deferred' }), TODAY)!)).toBe('Launch, due Fri, Dec 4, Deferred')
    expect(projectBarLabel(projectSpan(p('Kickoff', '2026-12-02', null), TODAY)!)).toBe('Kickoff, starts Wed, Dec 2, Active')
  })
})

describe('calendarProjectSpans', () => {
  it('keeps live projects with a due day only', () => {
    const spans = calendarProjectSpans(
      [p('due', null, '2026-12-05'), p('start-only', '2026-12-05', null), p('none', null, null), { ...p('gone', null, '2026-12-05'), stage: 'cancelled' }],
      TODAY,
    )
    expect(spans.map((s) => s.id)).toEqual(['due'])
  })
})

describe('projectBarsIn (the Week)', () => {
  const start = '2026-11-29'
  it('clips a bar to the window and says which ends are its own', () => {
    const [bar] = projectBarsIn(calendarProjectSpans([p('a', '2026-11-20', '2026-12-02')], TODAY), start, 7)
    expect(bar).toMatchObject({ startCol: 0, endCol: 3, startsHere: false, endsHere: true, lane: 0 })
  })

  it('draws a single-day mark on the due day', () => {
    const [bar] = projectBarsIn(calendarProjectSpans([p('a', null, '2026-12-03')], TODAY), start, 7)
    expect(bar).toMatchObject({ startCol: 4, endCol: 4, startsHere: true, endsHere: true })
  })

  it('stacks projects that share days in lanes, and reuses a lane once it is free', () => {
    const bars = projectBarsIn(
      calendarProjectSpans([p('a', '2026-11-29', '2026-12-01'), p('b', '2026-11-30', '2026-12-02'), p('c', '2026-12-03', '2026-12-04')], TODAY),
      start,
      7,
    )
    const lane = Object.fromEntries(bars.map((b) => [b.id, b.lane]))
    expect(lane).toEqual({ a: 0, b: 1, c: 0 })
    expect(laneCount(bars)).toBe(2)
  })

  it('leaves out a project wholly outside the window', () => {
    expect(projectBarsIn(calendarProjectSpans([p('a', null, '2026-12-25')], TODAY), start, 7)).toEqual([])
    expect(projectBarsIn(calendarProjectSpans([p('a', null, '2026-12-25')], TODAY), start, 0)).toEqual([])
  })
})

describe('projectBarsInWeekRow (the Month)', () => {
  // The row Nov 29 to Dec 5 shows in both November and December.
  const week = Array.from({ length: 7 }, (_, i) => addDays('2026-11-29', i))
  const spans = calendarProjectSpans([p('a', '2026-11-25', '2026-12-03')], TODAY)

  it('draws only the days that belong to the month, counted from the row', () => {
    expect(projectBarsInWeekRow(spans, week, '2026-11')[0]).toMatchObject({ startCol: 0, endCol: 1, startsHere: false, endsHere: false })
    expect(projectBarsInWeekRow(spans, week, '2026-12')[0]).toMatchObject({ startCol: 2, endCol: 4, startsHere: false, endsHere: true })
  })

  it('draws nothing in a row with no day of the month', () => {
    expect(projectBarsInWeekRow(spans, week, '2027-01')).toEqual([])
  })
})

// DATES THAT FILL THEMSELVES (LIVE-3892): a project nobody dated draws the run of its own dates and to-dos.
describe('derived project runs', () => {
  const days = {
    items: [
      { plan: 'a', date: '2026-12-10', kind: 'planning' },
      { plan: 'a', date: '2026-12-20', end: '2026-12-22', kind: 'pencil' },
      { plan: 'a', date: '2027-03-01', kind: 'cancelled' },
      { plan: 'one', date: '2026-12-10', kind: 'planning' },
    ],
    tasks: [
      { plan: 'a', due: '2026-12-04' },
      { plan: 'a', due: null },
      { plan: 'deal', due: '2026-12-04' },
      { plan: 'deal', due: '2026-12-18' },
    ],
  }

  it('runs from the first to the last day its dates and to-dos touch, skipping called-off dates', () => {
    expect(derivedProjectRun('a', days)).toEqual({ from: '2026-12-04', to: '2026-12-22' })
  })

  it('needs two different days: one day is already its own chip', () => {
    expect(derivedProjectRun('one', days)).toBeNull()
    expect(derivedProjectRun('nothing', days)).toBeNull()
  })

  it('is never Overdue and says where its days came from', () => {
    const span = derivedSpan(p('a', null, null), '2027-06-01', days)
    expect(span).toMatchObject({ from: '2026-12-04', to: '2026-12-22', dueOn: null, overdue: false, derived: true })
    expect(projectBarLabel(span!)).toContain('from its dates and to-dos')
  })

  it('never overrides a day the owner set, and skips deals and projects that are not active', () => {
    expect(derivedSpan(p('a', null, '2026-12-09'), TODAY, days)).toBeNull()
    expect(derivedSpan(p('deal', null, null, { targetKind: 'client' }), TODAY, days)).toBeNull()
    expect(derivedSpan(p('a', null, null, { status: 'done' }), TODAY, days)).toBeNull()
  })

  it('the calendar draws a derived run only when it is handed the days, after the dated projects rule', () => {
    const plans = [p('a', null, null), p('b', null, '2026-12-09'), p('deal', null, null, { targetKind: 'client' })]
    expect(calendarProjectSpans(plans, TODAY).map((s) => s.id)).toEqual(['b'])
    expect(calendarProjectSpans(plans, TODAY, days).map((s) => [s.id, Boolean(s.derived)])).toEqual([
      ['a', true],
      ['b', false],
    ])
  })
})

describe('the month stays readable with many deals and projects (owner 2026-12-15)', () => {
  it('never draws a deal as a bar, even with its own due day', () => {
    const plans = [p('deal', null, '2026-12-19', { targetKind: 'client' }), p('work', null, '2026-12-19')]
    expect(calendarProjectSpans(plans, TODAY).map((s) => s.id)).toEqual(['work'])
  })

  it('folds a month row after two lanes and opens it on request', () => {
    const bars = [0, 1, 2, 3, 4].map((lane) => ({ id: `p${lane}`, lane }))
    expect(foldProjectLanes(bars, false)).toEqual({ shown: bars.slice(0, 2), hidden: 3, lanes: 2 })
    expect(foldProjectLanes(bars, true)).toEqual({ shown: bars, hidden: 0, lanes: 5 })
    expect(foldProjectLanes(bars.slice(0, 2), false)).toEqual({ shown: bars.slice(0, 2), hidden: 0, lanes: 2 })
  })
})
