import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { bookingTouchReceipt, BOOKING_TOUCH } from '@/lib/qr/booking-touch'
import { recordBookingTouch } from './reach-booking-touch'
import { reachOutcomesInWindow } from './reach-outcomes'

const fx = vi.hoisted(() => ({ cookie: '', account: '', record: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => fx.account || null }))
vi.mock('next/headers', () => ({ cookies: async () => ({ delete: fx.remove }), headers: async () => new Headers({ cookie: fx.cookie }) }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: fx.record }))
const when = Date.parse('2026-12-01T10:00Z')
const iso = (minutes: number) => new Date(when + minutes * 60_000).toISOString()
const scan = { profile_id: null, scanned_at: iso(0), medium: 'nfc', qr_code_id: 'id', qr_codes: { slug: 'table', title: 'Table' } }
const booking = { id: 'private', member_profile_id: null, created_at: iso(5), status: 'confirmed' }
const receipt = { source: 'nfc', context: { bookingId: 'private', codeId: 'id', at: when } }
beforeEach(() => {
  vi.useFakeTimers({ now: when })
  vi.stubEnv('EVENT_INVITE_SECRET', 'offline')
  fx.record.mockReset()
  fx.remove.mockReset()
  fx.account = ''
  fx.cookie = 'fq_consent=granted; ' + BOOKING_TOUCH + '=' + bookingTouchReceipt('space', 'id', 'nfc')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

it('joins a consenting guest tap at placement to the confirmed booking and shows only aggregates', async () => {
  await recordBookingTouch('space', 'private')
  expect(fx.remove).toHaveBeenCalledWith(BOOKING_TOUCH)
  expect(fx.record).toHaveBeenCalledWith({
    idempotencyKey: 'booking_touch:private', eventType: 'space.booking_touch', source: 'nfc',
    actorProfileId: null, context: { ...receipt.context, spaceId: 'space' },
  })
  const rows = reachOutcomesInWindow([scan], [booking], [], iso(-1), iso(15), [fx.record.mock.calls[0][0]])
  expect(rows?.[1]).toMatchObject({ anonymous: 1, signedIn: 0, bookings: 1, codes: [{ slug: 'table', bookings: 1 }] })
  expect(JSON.stringify(rows)).not.toContain('private')
})

it('skips foreign, tampered, ambiguous, expired and revoked attribution without failing the booking', async () => {
  await recordBookingTouch('other', 'private')
  const valid = fx.cookie
  for (const cookie of [valid + 'x', valid + '.x', valid.replace('granted', 'denied'), valid + '; fq_ga_optout=1',
    valid + '; ' + valid.split('; ')[1], valid + '; fq_consent=denied']) {
    fx.cookie = cookie
    await recordBookingTouch('space', 'private')
  }
  fx.cookie = valid
  vi.setSystemTime(when + 86_400_001)
  await recordBookingTouch('space', 'private')
  expect(fx.record).not.toHaveBeenCalled()
  vi.setSystemTime(when + 10)
  fx.record.mockRejectedValueOnce(new Error('unavailable'))
  await expect(recordBookingTouch('space', 'private')).resolves.toBeUndefined()
  expect(fx.record).toHaveBeenCalledTimes(1)
})

it('requires the matching real code, medium, period and confirmed row, suppressing duplicate receipts', () => {
  const run = (s = scan, b = booking, r = [receipt]) =>
    reachOutcomesInWindow([s], [b], [], iso(-1), iso(3000), r)?.map(row => row.bookings)
  expect(run({ ...scan, qr_code_id: 'unrelated' })).toEqual([0, 0])
  expect(run({ ...scan, medium: 'qr' })).toEqual([0, 0])
  expect(run({ ...scan, scanned_at: iso(8) })).toEqual([0, 0])
  expect(run(scan, { ...booking, status: 'cancelled' })).toEqual([0, 0])
  expect(run(scan, { ...booking, status: 'pending' })).toEqual([0, 0])
  expect(run(scan, { ...booking, id: 'other' })).toEqual([0, 0])
  expect(run(scan, { ...booking, created_at: iso(1441) })).toEqual([0, 0])
  expect(run(scan, booking, [receipt, receipt])).toEqual([0, 0])
})

it('never applies a guest source to a switched account, even when it has no scans', async () => {
  fx.account = 'switched'
  await recordBookingTouch('space', 'private')
  expect(fx.record).not.toHaveBeenCalled()
  expect(reachOutcomesInWindow([scan], [{ ...booking, member_profile_id: 'user' }], [], iso(-1), iso(30), [receipt])
    ?.map(row => row.bookings)).toEqual([0, 0])
  const member = { ...scan, medium: 'qr', profile_id: 'user', scanned_at: iso(2) }
  const rows = reachOutcomesInWindow([scan, member], [{ ...booking, member_profile_id: 'user' }], [], iso(-1), iso(30), [receipt])
  expect(rows?.map(row => row.bookings)).toEqual([1, 0])
})

it('does not revive an old scan after withdrawal and regrant while server deletion is pending', async () => {
  const original = fx.cookie
  fx.cookie = original.replace('granted', 'denied') + '; fq_booking_reset=1'
  await recordBookingTouch('space', 'denied')
  fx.cookie = original + '; fq_booking_reset=1'
  await recordBookingTouch('space', 'regranted')
  expect(fx.record).not.toHaveBeenCalled()
})
