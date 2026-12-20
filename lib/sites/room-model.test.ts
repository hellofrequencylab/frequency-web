import { describe, expect, it } from 'vitest'
import { clock, money, roomPath, selectionFrom, selectionUrl, shiftDay } from './room-model'

describe('Collective room sign-in handoff', () => {
  const today = '2026-12-19'
  const choice = { room: '10d9a776-d124-4ef6-8483-438b5919ac78', day: '2027-01-01', duration: 120, minute: 0 }
  it('keeps local day and midnight, drops actor, privilege and price', () => {
    const url = new URL(selectionUrl(choice), 'https://example.com')
    const params = { ...Object.fromEntries(url.searchParams), manager: 'true', price: '1', person: 'me' }
    expect(selectionFrom(params, today)).toEqual(choice)
    expect(url.pathname).toBe(roomPath)
  })
  it('does not carry invalid or stale times through login', () => {
    for (const day of ['2027-02-30', '2026-12-18', shiftDay(today, 91), '//other.test']) {
      const selected = selectionFrom({ day, minute: '600', duration: '15', room: ['a', 'b'] }, today)
      expect(selectionUrl(selected)).toEqual(roomPath + '?duration=60')
    }
  })
  it('keeps dates independent of the local timezone and clock changes', () => {
    expect(shiftDay('2027-03-14', 1)).toBe('2027-03-15')
    expect(shiftDay('2027-11-07', 1)).toBe('2027-11-08')
    expect(clock(720)).toBe('12:00 pm')
    expect(clock(1440)).toBe('12:00 am')
    expect(money(4575)).toBe('$45.75')
  })
})
