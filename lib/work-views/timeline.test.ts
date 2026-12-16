import { describe, expect, it } from 'vitest'
import { dragDays, movedDays, shiftTimeline, timelineBar, timelineDayLeft, timelineTicks, timelineWindow, defaultTimelineZoom } from './timeline'

describe('the Timeline window', () => {
  it('opens on the week before the anchor and shows whole weeks', () => {
    const win = timelineWindow('weeks', '2026-12-16')
    expect(win.days).toBe(14)
    expect(win.start <= '2026-12-09').toBe(true)
    expect(win.start > '2026-12-02').toBe(true)
    expect(timelineWindow('month', '2026-12-16').days).toBe(42)
    expect(timelineWindow('quarter', '2026-12-16').days).toBe(91)
    expect(timelineWindow('month', '2026-12-16').start).toBe(win.start)
  })

  it('steps by whole weeks', () => {
    expect(shiftTimeline('2026-12-16', 'weeks', 1)).toBe('2026-12-23')
    expect(shiftTimeline('2026-12-16', 'month', -1)).toBe('2026-11-25')
    expect(shiftTimeline('2026-12-16', 'quarter', 1)).toBe('2027-01-27')
  })

  it('places a run of days as a share of the window', () => {
    const win = timelineWindow('weeks', '2026-12-16')
    const bar = timelineBar({ from: win.start, to: win.start }, win)
    expect(bar).toMatchObject({ left: 0, startsHere: true, endsHere: true })
    expect(bar?.width).toBeCloseTo(100 / 14)
    const whole = timelineBar({ from: '2026-01-01', to: '2027-12-31' }, win)
    expect(whole).toEqual({ left: 0, width: 100, startsHere: false, endsHere: false })
    expect(timelineBar({ from: '2026-01-01', to: '2026-01-05' }, win)).toBeNull()
    expect(timelineBar({ from: '2027-06-01', to: '2027-06-05' }, win)).toBeNull()
  })

  it('reads a run whose end is before its start as its first day', () => {
    const win = timelineWindow('weeks', '2026-12-16')
    expect(timelineBar({ from: win.start, to: '2026-01-01' }, win)?.width).toBeCloseTo(100 / 14)
  })

  it('finds a day and draws ticks a week apart, two at the widest zoom', () => {
    const win = timelineWindow('month', '2026-12-16')
    expect(timelineDayLeft(win.start, win)).toBe(0)
    expect(timelineDayLeft('2020-01-01', win)).toBeNull()
    expect(timelineTicks(win, 'month')).toHaveLength(6)
    const q = timelineWindow('quarter', '2026-12-16')
    expect(timelineTicks(q, 'quarter')).toHaveLength(7)
    expect(timelineTicks(q, 'quarter')[0].left).toBe(0)
  })

  it('turns a drag into whole days', () => {
    expect(dragDays(100, 1400, 14)).toBe(1)
    expect(dragDays(-340, 1400, 14)).toBe(-3)
    expect(dragDays(20, 1400, 14)).toBe(0)
    expect(dragDays(100, 0, 14)).toBe(0)
  })

  it('moves only the days a project has', () => {
    expect(movedDays({ startOn: '2026-12-01', dueOn: '2026-12-10' }, 3)).toEqual({ startOn: '2026-12-04', dueOn: '2026-12-13' })
    expect(movedDays({ startOn: null, dueOn: '2026-12-10' }, -2)).toEqual({ startOn: null, dueOn: '2026-12-08' })
  })

  it('opens a phone on one week, this week, with a tick a day', () => {
    expect([defaultTimelineZoom(true), defaultTimelineZoom(false)]).toEqual(['week', 'month'])
    const win = timelineWindow('week', '2026-12-16')
    expect(win.days).toBe(7)
    expect(win.start <= '2026-12-16' && win.end >= '2026-12-16').toBe(true)
    expect(timelineTicks(win, 'week')).toHaveLength(7)
    expect(shiftTimeline('2026-12-16', 'week', -1)).toBe('2026-12-09')
  })
})
