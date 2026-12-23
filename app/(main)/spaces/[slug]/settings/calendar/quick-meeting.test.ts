// LIVE-4614: quick add can make a team meeting, the kind the agenda and notes panel opens on.
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ edit: true, insert: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'dana' }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 's', timeZone: 'America/Los_Angeles' }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: m.edit, role: 'admin' }) }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: () => true }))
vi.mock('@/lib/calendar/entries-store', () => ({ insertCalendarEntries: m.insert }))
vi.mock('@/lib/calendar/plans-store', () => ({ archiveSpacePlanRows: vi.fn(), insertSpacePlan: vi.fn(), setPlanHoldRow: vi.fn() }))
vi.mock('@/lib/calendar/plan-activity-store', () => ({ recordPlanActivity: vi.fn() }))
vi.mock('@/lib/crm/tasks', () => ({ createTask: vi.fn() }))
import { addQuickItem } from './pencil-actions'

const input = { kind: 'meeting', title: 'Weekly', day: '2027-01-05', startMin: 600, durMin: 60 }
beforeEach(() => { m.edit = true; m.insert.mockReset().mockResolvedValue({ data: [{ id: 'e1' }] }) })

// Entry times are stored as the Space's own clock, like every other date on this calendar.
it('saves one timed meeting for the team, never public and never closing the day', async () => {
  expect(await addQuickItem('lake', input)).toEqual({ data: { kind: 'entry', id: 'e1', line: 'Team meeting added.' } })
  const [space, rows, by] = m.insert.mock.calls[0]
  expect([space, by, rows.length]).toEqual(['s', 'dana', 1])
  expect(rows[0]).toMatchObject({ kind: 'meeting', title: 'Weekly', visibility: 'team', blocks_time: false, all_day: false, starts_at: '2027-01-05T10:00:00.000Z', ends_at: '2027-01-05T11:00:00.000Z' })
})
it('ignores a request to hide a meeting from the team it is for', async () => {
  await addQuickItem('lake', { ...input, onlyMe: true })
  expect(m.insert.mock.calls[0][1][0].visibility).toBe('team')
})
it('refuses someone who cannot edit the calendar', async () => {
  m.edit = false
  expect(await addQuickItem('lake', input)).toHaveProperty('error')
  expect(m.insert).not.toHaveBeenCalled()
})
