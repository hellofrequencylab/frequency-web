import { expect, it } from 'vitest'
import { openings } from './time-planner'
it('shows the first three starts in the host zone, preserving buffer time', () => {
  const slots = (buffer: number) =>
    openings('2027-01-12', '09:00', '12:00', 45, buffer, 'America/Los_Angeles').map((ms) =>
      new Date(ms).toISOString().slice(11, 16),
    )
  expect(slots(0)).toEqual(['17:00', '17:45', '18:30'])
  expect(slots(15)).toEqual(['17:00', '18:00', '19:00'])
})
it('does not offer impossible dates, zero durations, overnight ranges or spring gaps', () => {
  for (const date of ['2027-02-29', '2027-03-14', ''])
    expect(openings(date, '02:00', '03:00', 30, 0, 'America/New_York')).toEqual([])
  expect(openings('2027-01-12', '09:00', '12:00', 0, 0, 'UTC')).toEqual([])
  expect(openings('2027-01-12', '23:00', '02:00', 60, 0, 'UTC')).toEqual([])
})
