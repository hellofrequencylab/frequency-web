import { describe, expect, it } from 'vitest'
import { eventZoomInput } from './event-zoom-input'

describe('eventZoomInput (LIVE-3926)', () => {
  it('turns a wall-clock Pacific start into the true instant and keeps the length', () => {
    const input = eventZoomInput({
      title: 'Session 1',
      starts_at: '2027-01-07 10:00:00+00',
      ends_at: '2027-01-07 11:30:00+00',
      time_zone: 'America/Los_Angeles',
    })
    expect(input).toEqual({ topic: 'Session 1', startsAt: '2027-01-07T18:00:00.000Z', durationMinutes: 90 })
  })

  it('falls back to one hour without a usable end', () => {
    expect(eventZoomInput({ title: ' ', starts_at: '2026-12-22T10:00:00', ends_at: null, time_zone: 'America/Los_Angeles' }))
      .toEqual({ topic: 'Event', startsAt: '2026-12-22T18:00:00.000Z', durationMinutes: 60 })
  })

  it('makes nothing without a start', () => {
    expect(eventZoomInput({ title: 'x', starts_at: null, ends_at: null, time_zone: null })).toBeNull()
  })
})
