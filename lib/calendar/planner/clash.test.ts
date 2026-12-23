import { describe, expect, it } from 'vitest'
import { findClashes, nearbyTimes, overlapsUnavailable, reviewMove } from './clash'
import type { PlannerItem } from './types'

const it_ = (o: Partial<PlannerItem> & { id: string }): PlannerItem => ({
  title: o.id,
  kind: 'pencil',
  date: '2026-10-27',
  startMin: 18 * 60,
  durMin: 60,
  ...o,
})
const repairs = it_({ id: 'repairs', kind: 'unavailable', date: '2026-10-26', end: '2026-10-28', startMin: null })

describe('findClashes', () => {
  it('flags a timed item inside a multi-day closure', () => {
    expect([...findClashes([it_({ id: 'stretch' }), repairs])]).toEqual(['stretch'])
  })
  it('flags the first and last day of the closure', () => {
    const out = findClashes([it_({ id: 'a', date: '2026-10-26' }), it_({ id: 'b', date: '2026-10-28' }), it_({ id: 'c', date: '2026-10-29' }), repairs])
    expect([...out].sort()).toEqual(['a', 'b'])
  })
  it('flags a multi-day item that runs into the block', () => {
    expect(findClashes([it_({ id: 'trip', date: '2026-10-24', end: '2026-10-26', startMin: null }), repairs]).has('trip')).toBe(true)
  })
  it('never flags unavailable or cancelled items', () => {
    const out = findClashes([repairs, it_({ id: 'x', kind: 'cancelled' }), it_({ id: 'other', kind: 'unavailable', date: '2026-10-27' })])
    expect(out.size).toBe(0)
  })
  it('flags every other kind, including a private meeting and a to-do block', () => {
    const out = findClashes([it_({ id: 'p', kind: 'private' }), it_({ id: 't', kind: 'todo' }), it_({ id: 'e', kind: 'event' }), repairs])
    expect([...out].sort()).toEqual(['e', 'p', 't'])
  })
  it('does not flag when nothing is unavailable', () => {
    expect(findClashes([it_({ id: 'a' })]).size).toBe(0)
  })
})

describe('timed against timed on one day', () => {
  const block = it_({ id: 'b', kind: 'unavailable', startMin: 14 * 60, durMin: 120 })
  it('needs the times to overlap', () => {
    expect(overlapsUnavailable(it_({ id: 'morning', startMin: 9 * 60 }), block)).toBe(false)
    expect(overlapsUnavailable(it_({ id: 'inside', startMin: 15 * 60 }), block)).toBe(true)
    expect(overlapsUnavailable(it_({ id: 'touching', startMin: 16 * 60 }), block)).toBe(false)
    expect(overlapsUnavailable(it_({ id: 'straddle', startMin: 13 * 60 + 30 }), block)).toBe(true)
  })
  it('treats an all-day item as clashing on the date alone', () => {
    expect(overlapsUnavailable(it_({ id: 'all', startMin: null }), block)).toBe(true)
  })
})

describe('review before a calendar move',()=>{
  const away = it_({ id:'away', kind:'unavailable', startMin:600 })
  const session = it_({ id:'session', startMin:540 })
  it('checks timed conflicts without moving the original, and accepts adjacent times',()=>{
    expect(reviewMove([session,away],[{id:'session',after:{...session,startMin:541}}])).toEqual([
      {id:'session',title:'session',date:session.date},
    ])
    expect(session.startMin).toBe(540)
    expect(reviewMove([session,away],[{id:'session',after:session}])).toEqual([])
  })
  it('also checks moving closures, ignoring cancellations and unrelated clashes',()=>{
    const other=it_({id:'other',startMin:640})
    const off=it_({...session,id:'off',kind:'cancelled'})
    expect(reviewMove([session,away,off,other],[{id:'away',after:{...away,startMin:500}}]).map(x=>x.id)).toEqual(['session'])
    expect(reviewMove([other,away],[])).toEqual([])
  })
  it('names the booked time a team meeting is moved onto, and stays quiet for closures and touching edges',()=>{
    const booked=it_({id:'booked',kind:'unavailable',startMin:840})
    const meeting=it_({id:'meeting',kind:'unavailable',startMin:900})
    const to=(startMin:number|null)=>reviewMove([booked,meeting,repairs],[{id:'meeting',after:{...meeting,startMin}}]).map(c=>c.id)
    expect(to(840)).toEqual(['booked'])
    expect(to(900)).toEqual([])
    expect(to(null)).toEqual([])
  })
  it('names the booking a team meeting is moved onto, the two being private time (LIVE-4734)',()=>{
    const booking=it_({id:'booking',kind:'private',startMin:840})
    const meeting=it_({id:'meeting',kind:'private',startMin:960})
    const note=it_({id:'note',kind:'private',startMin:null})
    const to=(startMin:number|null)=>reviewMove([booking,meeting,note],[{id:'meeting',after:{...meeting,startMin}}]).map(c=>c.id)
    expect(to(870)).toEqual(['booking'])
    expect(to(900)).toEqual([])
    expect(to(null)).toEqual([])
  })
  it('checks the affected dates of a repeating entry once each',()=>{
    const next=it_({id:'next',date:'2026-10-31'})
    const dates=[session,next].map(row=>({id:row.id,after:{...row, date:'2026-10-28'}}))
    expect(reviewMove([repairs,session,next,away],dates).map(c=>c.id)).toEqual(['session','next'])
  })
})

describe('nearbyTimes', () => {
  const item = it_({ id: 'sync', startMin: 600 })
  const target = it_({ id: 'closed', kind: 'unavailable', startMin: 720 })
  it('avoids visible appointments, permits touching edges and ignores cancelled entries', () => {
    const schedule = [item, target, it_({ id: 'call', startMin: 780 }), it_({ id: 'old', kind: 'cancelled', startMin: 660 })]
    expect(nearbyTimes(schedule, item, target)).toEqual([660, 645, 630])
  })
  it('respects all-day closures, midnight and repeating entries', () => {
    expect(nearbyTimes([repairs], item, target)).toEqual([])
    expect(nearbyTimes([], { ...item, series: true }, target)).toEqual([])
    expect(nearbyTimes([], item, { ...target, startMin: 0 })).toEqual([15, 30, 45])
  })
})
