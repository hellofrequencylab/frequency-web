import { expect, it, vi, beforeEach } from 'vitest'
import { isClientEvent, isTrackedEvent } from '@/lib/analytics/events'
import { pixelAllowsEvent } from '@/lib/analytics/sanitize'
import { track } from '@/lib/analytics/track'
import { recordCallResult, recordHostMilestones } from './creator-milestones'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn(async () => true) }))
const first = '2027-01-04T18:00:00.000Z'
const row = {
  own: false, key: 'space:a', kind: 'space' as const,
  signals: { 'host.first_outside_rsvp': first, 'host.repeat_attendee': 2 },
}
const snapshot = { available: true, unreadable: [], rows: [row] }
beforeEach(() => { vi.clearAllMocks() })

it.each(['host.first_outside_rsvp', 'host.repeat_attendee', 'walkthrough.outcome'])('keeps %s off the browser and pixels', name => {
  expect(isTrackedEvent(name)).toBe(true)
  expect(isClientEvent(name)).toBe(false)
  expect(pixelAllowsEvent(name)).toBe(false)
})

it('uses one stable key per host and milestone, with no guest or automation actor', async () => {
  for (let i = 0; i < 2; i++) await recordHostMilestones(snapshot, () => true)
  expect(vi.mocked(track).mock.calls.map(c => c[3]?.idempotencyKey)).toEqual([
    'host.first_outside_rsvp:space:a', 'host.repeat_attendee:space:a',
    'host.first_outside_rsvp:space:a', 'host.repeat_attendee:space:a',
  ])
  for (const [, detail, actor, opts] of vi.mocked(track).mock.calls) {
    expect(detail).toEqual({ hostKind: 'space', firstRsvpAt: first })
    expect(actor).toBeNull()
    expect(opts?.mirrorGa).toBe(false)
  }
})

it('excludes internal hosts, incomplete reads and hosts without seats', async () => {
  await recordHostMilestones({ ...snapshot, rows: [{ ...row, own: true },
    { ...row, signals: { 'host.first_outside_rsvp': null, 'host.repeat_attendee': 0 } }] }, () => true)
  await expect(recordHostMilestones({ ...snapshot, unreadable: ['team'] }, () => true)).rejects.toThrow()
  await expect(recordHostMilestones(snapshot, () => false)).rejects.toThrow()
  expect(track).not.toHaveBeenCalled()
})

it('counts a new version of a rebooked deal separately', async () => {
  await recordCallResult('d', 'v1', 'no_show')
  await recordCallResult('d', 'v2', 'held')
  expect(track).toHaveBeenCalledWith('walkthrough.outcome', { outcome: 'no_show' }, null,
    { idempotencyKey: 'walkthrough.outcome:d:v1', mirrorGa: false })
  expect(track).toHaveBeenCalledWith('walkthrough.outcome', { outcome: 'held' }, null,
    { idempotencyKey: 'walkthrough.outcome:d:v2', mirrorGa: false })
})
