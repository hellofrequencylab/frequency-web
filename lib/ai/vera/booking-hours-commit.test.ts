import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getSpaceBySlug: vi.fn(),
  getSpaceSchedule: vi.fn(),
  listSpaceAvailability: vi.fn(),
  setSpaceAvailability: vi.fn(),
  setSpaceSchedule: vi.fn(),
}))

vi.mock('@/lib/spaces/store', () => ({ getSpaceBySlug: mocks.getSpaceBySlug }))
vi.mock('@/lib/spaces/booking', () => ({
  getSpaceSchedule: mocks.getSpaceSchedule,
  listSpaceAvailability: mocks.listSpaceAvailability,
  setSpaceAvailability: mocks.setSpaceAvailability,
  setSpaceSchedule: mocks.setSpaceSchedule,
  resolveBookingZone: (stored: string | null, fallback: string | null) => stored ?? fallback ?? 'UTC',
}))

import { commitBookingHours } from './booking-hours-commit'

const settings = { timezone: null, bufferBeforeMinutes: 10, bufferAfterMinutes: 5, bookingWindowDays: 30, minNoticeMinutes: 120 }

describe('commitBookingHours (BOOK-021)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSpaceBySlug.mockResolvedValue({ id: 's1', slug: 'my-space', status: 'active', timeZone: 'America/Denver' })
    mocks.getSpaceSchedule.mockResolvedValue({ settings, overrides: [{ date: '2027-01-01', closed: true }] })
    mocks.listSpaceAvailability.mockResolvedValue([])
    mocks.setSpaceAvailability.mockResolvedValue({ ok: true })
    mocks.setSpaceSchedule.mockResolvedValue({ ok: true })
  })

  it('refuses a proposal outside the grammar and writes nothing', async () => {
    const out = await commitBookingHours('my-space', 'whenever', 60, null)
    expect(out.ok).toBe(false)
    expect(mocks.setSpaceAvailability).not.toHaveBeenCalled()
  })

  it('refuses a Space the caller cannot see', async () => {
    mocks.getSpaceBySlug.mockResolvedValue(null)
    expect((await commitBookingHours('gone', 'tue 10:00-16:00', 60, null)).ok).toBe(false)
    expect(mocks.setSpaceAvailability).not.toHaveBeenCalled()
  })

  it('saves the hours through the Availability action in the Space zone, and leaves the rules alone', async () => {
    const out = await commitBookingHours('my-space', 'tue-wed 10:00-16:00', 60, null)
    expect(out.ok).toBe(true)
    expect(mocks.setSpaceAvailability).toHaveBeenCalledWith('s1', [
      { weekday: 2, startMinute: 600, endMinute: 960, slotMinutes: 60, timezone: 'America/Denver' },
      { weekday: 3, startMinute: 600, endMinute: 960, slotMinutes: 60, timezone: 'America/Denver' },
    ])
    expect(mocks.setSpaceSchedule).not.toHaveBeenCalled()
  })

  it('changes only the minimum notice in the rules, keeping the rest and the date overrides', async () => {
    await commitBookingHours('my-space', 'tue 10:00-16:00', 60, 24)
    expect(mocks.setSpaceSchedule).toHaveBeenCalledWith('s1', {
      timezone: 'America/Denver',
      bufferBeforeMinutes: 10,
      bufferAfterMinutes: 5,
      bookingWindowDays: 30,
      minNoticeMinutes: 1440,
      overrides: [{ date: '2027-01-01', closed: true }],
    })
  })

  it('passes on a refusal from the Availability action', async () => {
    mocks.setSpaceAvailability.mockResolvedValue({ ok: false, error: 'You cannot edit this Space.' })
    const out = await commitBookingHours('my-space', 'tue 10:00-16:00', 60, 24)
    expect(out).toEqual({ ok: false, error: 'You cannot edit this Space.' })
    expect(mocks.setSpaceSchedule).not.toHaveBeenCalled()
  })
})
