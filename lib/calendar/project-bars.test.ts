import { describe, expect, it } from 'vitest'
import { addDays, weekStartOnOrBefore } from './planner/days'
import {
  calendarProjectSpans,
  laneCount,
  projectBarLabel,
  projectBarsIn,
  projectBarsInWeekRow,
  projectSpan,
  projectTimeline,
  timelineRange,
  TIMELINE_WEEKS,
} from './project-bars'

// PROJECTS ON THE CALENDAR AND THE TIMELINE (SCAN-1414): which days a project's bar covers inside what is
// on screen, how bars stack, and how the Timeline orders and pins its rows.

const TODAY = '2026-12-01'
const p = (id: string, startOn: string | null, dueOn: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  startOn,
  dueOn,
  status: 'on_track',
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
    expect(projectBarLabel(projectSpan(p('Launch', '2026-12-02', '2026-12-04', { status: 'at_risk' }), TODAY)!)).toBe('Launch, due Fri, Dec 4, At risk')
    expect(projectBarLabel(projectSpan(p('Kickoff', '2026-12-02', null), TODAY)!)).toBe('Kickoff, starts Wed, Dec 2, On track')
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

describe('the Timeline', () => {
  const range = timelineRange(TODAY)

  it('runs from this week through twelve more', () => {
    expect(range.start).toBe(weekStartOnOrBefore(TODAY))
    expect(range.days).toBe(TIMELINE_WEEKS * 7)
    expect(range.weekStarts).toHaveLength(TIMELINE_WEEKS)
    expect(range.end).toBe(addDays(range.start, TIMELINE_WEEKS * 7 - 1))
    expect(range.todayCol).toBe(2)
  })

  it('orders rows by start then due, and lists projects with no days apart', () => {
    const { rows, undated } = projectTimeline(
      [p('late-start', '2026-12-20', '2026-12-30'), p('due-only', null, '2026-12-10'), p('early', '2026-12-02', '2027-01-15'), p('nodays', null, null), p('same-start', '2026-12-02', '2026-12-05')],
      TODAY,
      range,
    )
    expect(rows.map((r) => r.id)).toEqual(['same-start', 'early', 'due-only', 'late-start'])
    expect(undated.map((u) => u.id)).toEqual(['nodays'])
  })

  it('places a bar by day inside the range and cuts it at the edges', () => {
    const { rows } = projectTimeline([p('a', '2026-11-01', '2026-12-03'), p('b', '2027-02-01', '2027-06-01')], TODAY, range)
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(byId.a).toMatchObject({ startCol: 0, endCol: 4, startsHere: false, endsHere: true, pinned: null })
    expect(byId.b).toMatchObject({ startsHere: true, endsHere: false, endCol: range.days - 1, pinned: null })
  })

  it('pins earlier overdue work at the left edge, and later work at the right', () => {
    const { rows } = projectTimeline([p('late', '2026-10-01', '2026-10-20'), p('far', '2027-05-01', '2027-05-09')], TODAY, range)
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(byId.late).toMatchObject({ pinned: 'before', startCol: 0, endCol: 0, overdue: true })
    expect(byId.far).toMatchObject({ pinned: 'after', startCol: range.days - 1 })
    expect(rows[0].id).toBe('late')
  })

  it('keeps a Done project that ended before the range off the Timeline', () => {
    const { rows, undated } = projectTimeline([p('shipped', '2026-10-01', '2026-10-20', { status: 'done' })], TODAY, range)
    expect(rows).toEqual([])
    expect(undated).toEqual([])
  })
})
