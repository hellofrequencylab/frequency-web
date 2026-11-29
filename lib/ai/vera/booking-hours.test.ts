import { describe, expect, it } from 'vitest'
import { veraBookingHours, veraBookingHoursCard, veraBookingHoursGuide, veraHoursWords } from './booking-hours'

describe('Vera booking hours (BOOK-021)', () => {
  it('reads a range, a list and a single day', () => {
    const checked = veraBookingHours('tue-thu 10:00-16:00; fri 12:00-16:00', 60)
    expect(checked?.windows).toEqual([
      { weekday: 2, startMinute: 600, endMinute: 960 },
      { weekday: 3, startMinute: 600, endMinute: 960 },
      { weekday: 4, startMinute: 600, endMinute: 960 },
      { weekday: 5, startMinute: 720, endMinute: 960 },
    ])
    expect(checked?.sessionMinutes).toBe(60)
    expect(checked?.noticeHours).toBeNull()
    expect(veraBookingHours('mon,wed 9:00-12:00', 30)?.windows.map((w) => w.weekday)).toEqual([1, 3])
  })

  it('lets a range wrap the weekend and sorts the week from Monday', () => {
    expect(veraBookingHours('sat-mon 10:00-12:00', 30)?.windows.map((w) => w.weekday)).toEqual([1, 6, 0])
  })

  it('allows two windows on one day when they do not overlap', () => {
    expect(veraBookingHours('mon 9:00-12:00; mon 13:00-17:00', 60)?.windows).toHaveLength(2)
    expect(veraBookingHours('mon 9:00-12:00; mon 11:00-17:00', 60)).toBeNull()
  })

  it('refuses anything outside the grammar or the forms', () => {
    expect(veraBookingHours('whenever', 60)).toBeNull()
    expect(veraBookingHours('', 60)).toBeNull()
    expect(veraBookingHours('tue 10:00-16:00', 50)).toBeNull()
    expect(veraBookingHours('tue 10:00-16:00', '60')).toBeNull()
    expect(veraBookingHours('tue 16:00-10:00', 60)).toBeNull()
    expect(veraBookingHours('tue 10:00-10:30', 60)).toBeNull()
    expect(veraBookingHours('tue 25:00-26:00', 60)).toBeNull()
    expect(veraBookingHours('xyz 10:00-16:00', 60)).toBeNull()
    expect(veraBookingHours('tue 10:00-16:00', 60, 3)).toBeNull()
    expect(veraBookingHours(null, 60)).toBeNull()
  })

  it('keeps a minimum notice only when it is one the form offers', () => {
    expect(veraBookingHours('tue 10:00-16:00', 60, 24)?.noticeHours).toBe(24)
    expect(veraBookingHours('tue 10:00-16:00', 60, 0)?.noticeHours).toBe(0)
  })

  it('says the hours back in plain words on the card', () => {
    expect(veraBookingHoursCard('tue-thu 10:00-16:00; fri 12:00-16:00', 60)).toBe(
      'Take bookings Tuesday to Thursday 10 AM to 4 PM; Friday 12 PM to 4 PM, in 60 minute sessions? This replaces the hours you have now.',
    )
    expect(veraBookingHoursCard('mon 9:30-12:00', 30, 24)).toContain('At least 24 hours notice.')
    expect(veraBookingHoursCard('mon 9:30-12:00', 30, 1)).toContain('At least 1 hour notice.')
    expect(veraBookingHoursCard('mon 9:30-12:00', 30, 0)).toContain('No minimum notice.')
    expect(veraBookingHoursCard('nonsense', 30)).toBeNull()
  })

  it('groups days that share hours and names split days', () => {
    expect(veraHoursWords([
      { weekday: 1, startMinute: 540, endMinute: 720 },
      { weekday: 1, startMinute: 780, endMinute: 1020 },
      { weekday: 3, startMinute: 540, endMinute: 720 },
      { weekday: 4, startMinute: 540, endMinute: 720 },
    ])).toBe('Monday 9 AM to 12 PM and 1 PM to 5 PM; Wednesday and Thursday 9 AM to 12 PM')
  })

  it('tells Vera the tool, the Space and the hours now', () => {
    const guide = veraBookingHoursGuide('my-space', [])
    expect(guide).toContain('set_booking_hours')
    expect(guide).toContain('space "my-space"')
    expect(guide).toContain('none set')
    expect(veraBookingHoursGuide('my-space', [{ weekday: 2, startMinute: 600, endMinute: 960 }])).toContain('Tuesday 10 AM to 4 PM')
  })
})
