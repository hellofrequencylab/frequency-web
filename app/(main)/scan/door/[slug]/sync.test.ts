import { beforeEach, describe, expect, it, vi } from 'vitest'
import { signDoorShift } from '@/lib/events/door-shift'
import { scanTicketAtDoor, settleDoorReview, syncDoorScans } from './actions'

// Offline scans, at the server boundary. The database half (one admission, one record, the races) runs on
// real PostgreSQL in test/local-db/checkin_admission.py; here the store is mocked.
const mocks = vi.hoisted(() => ({ profile: vi.fn(), door: vi.fn(), read: vi.fn(), mark: vi.fn(), record: vi.fn(), resolve: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: mocks.profile }))
// Who holds the door is decided in lib/events/door-access.ts and proven in door-gate.test.ts.
vi.mock('@/lib/events/door-access', () => ({ doorAccess: mocks.door }))
vi.mock('@/lib/events/ticket-pass-store', () => ({
  loadTicketPass: mocks.read, markSeatAtDoor: mocks.mark, doorCounts: async () => ({ in: 1, total: 5 }),
  recordOfflineScan: mocks.record, resolveDoorReview: mocks.resolve,
}))
vi.mock('@/lib/billing/tickets', () => ({ createTicketCheckout: vi.fn() }))
vi.mock('@/lib/qr/render', () => ({ renderQrSvg: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const EVENT = id(1)
const HELPER = id(2)
const token = 't' + 'a'.repeat(32) + '.' + 'b'.repeat(22)
const pass = {
  token, seatId: id(9), holderName: 'Mia Local', holder: { profileId: null, guestEmail: null },
  event: { id: EVENT, slug: 'open-studio', title: 'Open Studio', doorPriceCents: 0, isCancelled: false },
  seat: { kind: 'ticket', status: 'succeeded', approvalStatus: null, refunded: false, attendedAt: null, paidOnline: true, admits: 1 },
}
const runs = 'events_staff'
const now = () => new Date().toISOString()
const scan = (n = 50, scannedAt = now()) => ({ id: id(n), token, scannedAt })
const shift = (at = new Date(Date.now() - 3_600_000)) => signDoorShift(EVENT, HELPER, at)

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('TICKET_PASS_SECRET', 'test-only')
  mocks.profile.mockResolvedValue(HELPER)
  mocks.door.mockResolvedValue(runs)
  mocks.read.mockResolvedValue(pass)
  mocks.record.mockResolvedValue({ outcome: 'admitted', reason: null, at: now() })
})

describe('syncing offline scans', () => {
  it('processes a scan taken in the shift by someone who still runs the event', async () => {
    const r = await syncDoorScans(EVENT, shift(), [scan()])
    expect(r).toMatchObject({ ok: true, scans: [{ id: id(50), outcome: 'admitted', holderName: 'Mia Local' }] })
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ scanId: id(50), seatId: id(9), byProfileId: HELPER, hold: null }))
  })

  it('records a scan by a revoked helper for review, and tells them nothing about the guest', async () => {
    mocks.door.mockResolvedValue(null)
    mocks.record.mockResolvedValue({ outcome: 'review', reason: 'shift_revoked', at: null })
    const r = await syncDoorScans(EVENT, shift(), [scan()])
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ hold: 'shift_revoked' }))
    expect(r).toEqual({ ok: true, scans: [{ id: id(50), outcome: 'review', reason: 'shift_revoked' }], counts: null })
  })

  it('holds a scan taken after the shift ended, even from someone who still runs the event', async () => {
    await syncDoorScans(EVENT, shift(new Date(Date.now() - 13 * 3_600_000)), [scan()])
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ hold: 'shift_expired' }))
  })

  it('asks for authority again before every write, so access that ends mid-batch stops admitting', async () => {
    mocks.door.mockResolvedValueOnce(runs).mockResolvedValue(null)
    await syncDoorScans(EVENT, shift(), [scan(50), scan(51)])
    expect(mocks.record.mock.calls.map(([c]) => c.hold)).toEqual([null, 'shift_revoked'])
  })

  it.each([
    ['no shift', null],
    ['a forged shift', () => shift().slice(0, -1) + (shift().endsWith('A') ? 'B' : 'A')],
    ["another event's shift", () => signDoorShift(id(3), HELPER)],
    ["another person's shift", () => signDoorShift(EVENT, id(4))],
  ])('refuses %s and writes nothing', async (_name, make) => {
    for (const role of [runs, null]) {
      mocks.door.mockResolvedValue(role)
      expect(await syncDoorScans(EVENT, typeof make === 'function' ? make() : make, [scan()])).toEqual({ ok: false, error: 'forbidden' })
    }
    expect(mocks.record).not.toHaveBeenCalled()
  })

  it('leaves the scan on the phone when signed out or when the record did not save', async () => {
    mocks.record.mockResolvedValue(null)
    expect(await syncDoorScans(EVENT, shift(), [scan()])).toMatchObject({ ok: true, scans: [{ outcome: 'retry' }] })
    mocks.profile.mockResolvedValue(null)
    expect(await syncDoorScans(EVENT, shift(), [scan()])).toEqual({ ok: false, error: 'signed_out' })
  })

  it("never admits another event's ticket, and marks an unpaid seat as owing", async () => {
    mocks.read.mockResolvedValueOnce({ ...pass, event: { ...pass.event, id: id(3) } })
    expect(await syncDoorScans(EVENT, shift(), [scan()])).toMatchObject({ scans: [{ outcome: 'not_a_ticket' }] })
    expect(mocks.record).not.toHaveBeenCalled()
    mocks.read.mockResolvedValueOnce({ ...pass, event: { ...pass.event, doorPriceCents: 1200 }, seat: { ...pass.seat, paidOnline: false } })
    await syncDoorScans(EVENT, shift(), [scan()])
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ owes: true }))
  })
})

it('a live scan stops when access ends between the read and the write', async () => {
  mocks.door.mockResolvedValueOnce(runs).mockResolvedValue(null)
  expect(await scanTicketAtDoor(EVENT, 'open-studio', token)).toEqual({ ok: false, error: 'forbidden' })
  expect(mocks.mark).not.toHaveBeenCalled()
})

it("only someone who runs this event settles a review: a second Space's staff are refused by direct call", async () => {
  mocks.door.mockResolvedValue(null)
  expect(await settleDoorReview(EVENT, 'open-studio', id(50), true)).toEqual({ ok: false, error: 'forbidden' })
  expect(mocks.resolve).not.toHaveBeenCalled()
  mocks.door.mockResolvedValue(runs)
  mocks.resolve.mockResolvedValue('refused')
  expect(await settleDoorReview(EVENT, 'open-studio', id(50), true)).toEqual({ ok: false, error: 'refused' })
})
