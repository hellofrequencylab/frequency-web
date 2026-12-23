import { describe, it, expect, beforeEach, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { STALE_ENTRY } from '@/lib/calendar/entries'
import { isError } from '@/lib/action-result'

// MOVE THE DATE, MOVE THE PREP LIST (PROG-CAL5, ADR-1386 P5).
//
// The joint that turns relative scheduling from a stored number into the thing an owner feels: when
// a date that belongs to a Plan is saved onto a DIFFERENT DAY, every anchored to-do on that Plan is
// re-resolved. Without this test the wiring is one careless edit from being dead again, which is
// exactly how the column came to hold offsets nothing read.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: vi.fn() }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: vi.fn() }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: vi.fn(() => true) }))
vi.mock('@/lib/log', () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/events/store', () => ({ listSpaceCalendarEvents: vi.fn(async () => []) }))
vi.mock('@/lib/calendar/bookings-store', () => ({ listBookingCalendarItems: vi.fn(async () => []) }))
vi.mock('@/lib/calendar/due-dates-store', () => ({ listDueDateItems: vi.fn(async () => []) }))
vi.mock('@/lib/calendar/day-notes-store', () => ({
  deleteDayNote: vi.fn(),
  insertDayNote: vi.fn(),
  listDayNotes: vi.fn(async () => []),
  updateDayNote: vi.fn(),
}))
vi.mock('@/lib/calendar/entries-store', () => ({
  countOptionGroup: vi.fn(async () => 1),
  deleteCalendarEntryRow: vi.fn(),
  getCalendarEntryRow: vi.fn(),
  insertCalendarEntries: vi.fn(),
  keepPencilDateRow: vi.fn(),
  splitCalendarSeriesRow: vi.fn(),
  listSpaceCalendarEntries: vi.fn(async () => []),
  listStaffCalendarItems: vi.fn(async () => []),
  updateCalendarEntryRow: vi.fn(),
}))
vi.mock('./plan-actions', () => ({
  reanchorPlanTodos: vi.fn(),
  transitionPlanStage: vi.fn(),
}))

import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { log } from '@/lib/log'
import { getCalendarEntryRow, listStaffCalendarItems, splitCalendarSeriesRow, updateCalendarEntryRow } from '@/lib/calendar/entries-store'
import { reanchorPlanTodos, transitionPlanStage } from './plan-actions'
import { reviewCalendarDates, saveCalendarEntry, saveCalendarEntryOccurrence } from './entry-actions'

const REV = '2026-10-21T21:30:05.123456+00:00'
const ENTRY = '33333333-3333-4333-8333-333333333333'
const PLAN = '11111111-1111-4111-8111-111111111111'

/** The date as it stands before the owner edits it: a private entry belonging to a Plan. */
function currentRow(over: Record<string, unknown> = {}) {
  return {
    id: ENTRY,
    updated_at: REV,
    space_id: 'space-1',
    kind: 'private',
    title: 'Autumn retreat',
    notes: null,
    location: null,
    all_day: true,
    starts_at: '2026-10-22T00:00:00.000Z',
    ends_at: '2026-10-23T00:00:00.000Z',
    time_zone: 'UTC',
    status: 'busy',
    blocks_time: true,
    visibility: 'team',
    option_group: null,
    hold_expires_at: null,
    stage: null,
    description: null,
    plan_id: PLAN,
    ...over,
  }
}

/** What the staff form sends back. `startDate` is the only thing these tests vary. */
function formInput(startDate: string, over: Record<string, unknown> = {}) {
  return {
    kind: 'private',
    title: 'Autumn retreat',
    allDay: true,
    revision: REV,
    startDate,
    endDate: startDate,
    timeZone: 'UTC',
    blocksTime: true,
    showPublicly: false,
    planId: PLAN,
    ...over,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCallerProfile).mockResolvedValue({ id: 'owner-1' } as never)
  vi.mocked(getVisibleSpaceBySlug).mockResolvedValue({ id: 'space-1' } as never)
  vi.mocked(getSpaceCapabilities).mockResolvedValue({ canEditProfile: true, role: 'owner' } as never)
  vi.mocked(getCalendarEntryRow).mockResolvedValue(currentRow() as never)
  vi.mocked(updateCalendarEntryRow).mockResolvedValue({ data: true } as never)
  vi.mocked(reanchorPlanTodos).mockResolvedValue({ data: { moved: 0, anchorDay: null } } as never)
})

describe('saving a Plan-linked date onto a new day', () => {
  it('rejects a revoked editor even if the current render cached an earlier grant', async () => {
    vi.mocked(getSpaceCapabilities).mockImplementation(async (_space, _actor, options) => (
      options?.freshMembership
        ? { canEditProfile: false, role: null }
        : { canEditProfile: true, role: 'editor' }
    ) as never)
    expect(await saveCalendarEntry('royal-temple', ENTRY, formInput('2026-10-29') as never))
      .toEqual({ error: 'You do not have access to this calendar.' })
    expect(getCalendarEntryRow).not.toHaveBeenCalled()
    expect(updateCalendarEntryRow).not.toHaveBeenCalled()
    expect(reanchorPlanTodos).not.toHaveBeenCalled()
  })

  it('re-anchors that Plan to-do list', async () => {
    const res = await saveCalendarEntry('royal-temple', ENTRY, formInput('2026-10-29') as never)
    expect(isError(res)).toBe(false)
    expect(reanchorPlanTodos).toHaveBeenCalledWith('royal-temple', PLAN)
  })

  it('leaves the list alone when the day did not change', async () => {
    const res = await saveCalendarEntry('royal-temple', ENTRY, formInput('2026-10-22', { title: 'Autumn retreat, renamed' }) as never)
    expect(isError(res)).toBe(false)
    expect(reanchorPlanTodos).not.toHaveBeenCalled()
  })

  it('does nothing for a date that belongs to no Plan', async () => {
    vi.mocked(getCalendarEntryRow).mockResolvedValue(currentRow({ plan_id: null }) as never)
    await saveCalendarEntry('royal-temple', ENTRY, formInput('2026-10-29', { planId: null }) as never)
    expect(reanchorPlanTodos).not.toHaveBeenCalled()
  })

  it('never re-anchors after a write that failed', async () => {
    vi.mocked(updateCalendarEntryRow).mockResolvedValue({ error: 'The entry could not be saved.' } as never)
    expect(isError(await saveCalendarEntry('royal-temple', ENTRY, formInput('2026-10-29') as never))).toBe(true)
    expect(reanchorPlanTodos).not.toHaveBeenCalled()
  })

  // The date DID save. Telling the owner it did not would be a lie; saying nothing at all would make
  // a stuck checklist invisible, which is the failure this row exists to stop repeating.
  it('still saves the date when the re-anchor fails, and leaves a line that says so', async () => {
    vi.mocked(reanchorPlanTodos).mockResolvedValue({ error: 'Some to-dos did not move with the date.' } as never)
    const res = await saveCalendarEntry('royal-temple', ENTRY, formInput('2026-10-29') as never)
    expect(isError(res)).toBe(false)
    expect(log.error).toHaveBeenCalledWith(
      'calendar.plan.reanchor_failed',
      expect.objectContaining({ plan_id: PLAN, day_key: '2026-10-29' }),
    )
  })
})

describe('Calendar revision checks', () => {
  it.each([undefined, '2026-10-21T21:30:05.123455+00:00'])('refuses missing or stale revisions before moving tasks (%s)', async revision => {
    const result = await saveCalendarEntry('sample-studio', ENTRY, formInput('2026-10-29', { revision }) as never)
    expect(result).toMatchObject({ error: expect.stringContaining('changed') })
    expect(updateCalendarEntryRow).not.toHaveBeenCalled()
    expect(reanchorPlanTodos).not.toHaveBeenCalled()
  })

  it('returns the new revision from the write for safe undo', async () => {
    const revision = '2026-10-21T21:30:05.123457+00:00'
    vi.mocked(updateCalendarEntryRow).mockResolvedValue({ data: true, revision } as never)
    expect(await saveCalendarEntry('sample-studio', ENTRY, formInput('2026-10-29') as never)).toEqual({ data: { revision } })
    expect(vi.mocked(updateCalendarEntryRow).mock.calls[0]).toContain(REV)
  })

  it('checks a revoked editor before reading their open entry', async () => {
    vi.mocked(getSpaceCapabilities).mockResolvedValue({ canEditProfile: false } as never)
    expect(await saveCalendarEntry('sample-studio', ENTRY, formInput('2026-10-29') as never)).toMatchObject({ error: expect.stringContaining('access') })
    expect(getCalendarEntryRow).not.toHaveBeenCalled()
    expect(updateCalendarEntryRow).not.toHaveBeenCalled()
  })
})

it('does not replay a stale Pencil after the project transition advanced its revision', async () => {
  vi.mocked(getCalendarEntryRow).mockResolvedValue(currentRow({ kind: 'pencil', stage: 'pencil' }) as never)
  vi.mocked(transitionPlanStage).mockResolvedValue({ data: undefined })
  const input = formInput('2026-10-22', { kind: 'pencil', stage: 'cancelled' })
  expect(await saveCalendarEntry('sample-studio', ENTRY, input as never)).toEqual({ data: undefined })
  expect(transitionPlanStage).toHaveBeenCalledWith('sample-studio', PLAN, 'cancelled')
  expect(updateCalendarEntryRow).not.toHaveBeenCalled()
})

describe('calendar destination check', () => {
  it('reads only the active Space and returns times without titles or notes', async () => {
    vi.mocked(listStaffCalendarItems).mockResolvedValueOnce([{
      dayKey: '2027-03-14', slug: 'busy', layer: 'unavailable', title: 'Private title', notes: 'Private notes',
      timeLabel: '7 PM', endTimeLabel: '8 PM',
    }] as never)
    const result = await reviewCalendarDates('royal-temple', ENTRY, '2027-03-14', '2027-03-14')
    expect(listStaffCalendarItems).toHaveBeenCalledExactlyOnceWith('space-1', '2027-03-14', '2027-03-15', { editable: true, requireComplete: true })
    expect(result).toEqual({ data: [{
      id: 'busy:2027-03-14', date: '2027-03-14', end: null, title: 'Unavailable', kind: 'unavailable', startMin: 1140, durMin: 60,
    }] })
  })

  it('refuses an incomplete read and does not look up calendar times after revocation', async () => {
    vi.mocked(listStaffCalendarItems).mockRejectedValueOnce(new Error('unavailable'))
    expect(await reviewCalendarDates('royal-temple', ENTRY, '2027-03-14', '2027-03-14')).toHaveProperty('error')
    vi.mocked(getSpaceCapabilities).mockResolvedValueOnce({ canEditProfile: false } as never)
    expect(await reviewCalendarDates('royal-temple', ENTRY, '2027-03-14', '2027-03-14')).toHaveProperty('error')
    expect(listStaffCalendarItems).toHaveBeenCalledTimes(1)
  })

  it('refuses a stale single-date edit before calling the split procedure', async () => {
    const old = formInput('2026-10-29', { revision: 'old' })
    expect(await saveCalendarEntryOccurrence('royal-temple', ENTRY, '2026-10-22', old as never)).toHaveProperty('error')
    expect(splitCalendarSeriesRow).not.toHaveBeenCalled()
  })
})

it('refreshes the calendar when a competing edit wins the series lock', async () => {
  vi.mocked(getCalendarEntryRow).mockResolvedValueOnce(currentRow({
    kind: 'pencil', recurrence_rule: 'FREQ=WEEKLY', exception_dates: [], stage: 'pencil',
  }) as never)
  vi.mocked(splitCalendarSeriesRow).mockResolvedValueOnce({ error: STALE_ENTRY })
  const input = formInput('2026-10-29', { kind: 'pencil', stage: 'pencil', repeat: 'FREQ=WEEKLY' })
  const result = await saveCalendarEntryOccurrence('sample-studio', ENTRY, '2026-10-29', input as never)
  expect(result).toEqual({ error: STALE_ENTRY })
  expect(splitCalendarSeriesRow).toHaveBeenCalledWith('space-1', ENTRY, '2026-10-29', expect.objectContaining({ recurrence_rule: null }), REV)
  expect(revalidatePath).toHaveBeenCalled()
})
